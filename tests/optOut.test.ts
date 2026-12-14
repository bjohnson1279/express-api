const mPrismaClient = {
  customerPhone: { findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
  customer: { findUnique: jest.fn() },
  notificationPreference: { upsert: jest.fn(), findUnique: jest.fn() },
  contactLog: { create: jest.fn() },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mPrismaClient),
}));

import twilio from 'twilio';
import {
  classifySmsKeyword,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  buildUnsubscribeUrl,
  listUnsubscribeHeaders,
} from '../src/domains/comms/optOut';
import { ConsentService } from '../src/domains/comms/ConsentService';
import { TwilioWebhookController } from '../src/domains/comms/TwilioWebhookController';
import { showUnsubscribePage, unsubscribe } from '../src/domains/comms/unsubscribeRoutes';

function mockReply() {
  const res: any = { status: jest.fn(), send: jest.fn(), header: jest.fn(), type: jest.fn() };
  res.status.mockReturnValue(res);
  res.header.mockReturnValue(res);
  res.type.mockReturnValue(res);
  return res;
}

const ENV = { ...process.env };

describe('Feature #19 opt-out', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...ENV, UNSUBSCRIBE_SECRET: 'test-secret', PUBLIC_API_URL: 'https://api.example.com/' };
    delete process.env.TWILIO_AUTH_TOKEN;
  });
  afterAll(() => { process.env = ENV; });

  describe('classifySmsKeyword', () => {
    it.each(['STOP', 'stop', ' Stop. ', 'STOPALL', 'unsubscribe', 'Cancel', 'END', 'quit', 'revoke', 'opt out', 'Opt-Out', 'OPTOUT'])(
      'treats %p as an opt-out', (body) => expect(classifySmsKeyword(body)).toBe('OPT_OUT'),
    );
    it.each(['START', 'start', 'Unstop', 'yes'])('treats %p as an opt-in', (body) => expect(classifySmsKeyword(body)).toBe('OPT_IN'));
    it.each(['please stop by tomorrow', 'Can you cancel my Tuesday visit?', 'HELP', '', undefined, 42])(
      'ignores %p', (body) => expect(classifySmsKeyword(body)).toBeNull(),
    );
  });

  describe('unsubscribe tokens', () => {
    it('round-trips a customer id', () => {
      const token = signUnsubscribeToken('cust-1')!;
      expect(verifyUnsubscribeToken(token)).toBe('cust-1');
    });
    it('rejects tampered, malformed and foreign tokens', () => {
      const token = signUnsubscribeToken('cust-1')!;
      const [, sig] = token.split('.');
      const forged = `${Buffer.from('cust-2').toString('base64url')}.${sig}`;
      expect(verifyUnsubscribeToken(forged)).toBeNull();
      expect(verifyUnsubscribeToken('garbage')).toBeNull();
      expect(verifyUnsubscribeToken(`${token}.extra`)).toBeNull();
      expect(verifyUnsubscribeToken(undefined)).toBeNull();
      process.env.UNSUBSCRIBE_SECRET = 'other-secret';
      expect(verifyUnsubscribeToken(token)).toBeNull();
    });
    it('builds the URL and RFC 8058 headers, or nothing when unconfigured', () => {
      const url = buildUnsubscribeUrl('cust-1')!;
      expect(url.startsWith('https://api.example.com/api/v1/public/unsubscribe?token=')).toBe(true);
      expect(listUnsubscribeHeaders('cust-1')).toEqual({
        'List-Unsubscribe': `<${url}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      });
      delete process.env.UNSUBSCRIBE_SECRET;
      expect(buildUnsubscribeUrl('cust-1')).toBeNull();
      expect(listUnsubscribeHeaders('cust-1')).toBeNull();
    });
  });

  describe('ConsentService', () => {
    it('STOP turns SMS off for every customer on the number and logs it', async () => {
      mPrismaClient.customerPhone.findMany.mockResolvedValueOnce([
        { id: 'p1', customerId: 'c1', customer: { user: { tenantId: 't1' } } },
        { id: 'p2', customerId: 'c2', customer: { user: { tenantId: 't2' } } },
        { id: 'p3', customerId: 'c3', customer: { user: null } },
      ]);
      const affected = await ConsentService.applySmsKeyword('+15550100', 'OPT_OUT', 'STOP');
      expect(affected).toEqual(['c1', 'c2']);
      expect(mPrismaClient.notificationPreference.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { customerId: 'c1' },
        update: expect.objectContaining({ smsEnabled: false, optOutTimestamp: expect.any(Date) }),
      }));
      expect(mPrismaClient.customerPhone.update).toHaveBeenCalledWith({ where: { id: 'p2' }, data: { receivesSms: false } });
      expect(mPrismaClient.contactLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
        tenantId: 't2', customerId: 'c2', channel: 'SMS', summary: expect.stringContaining('opt-out'),
      }) });
    });

    it('START turns SMS back on and records consent', async () => {
      mPrismaClient.customerPhone.findMany.mockResolvedValueOnce([
        { id: 'p1', customerId: 'c1', customer: { user: { tenantId: 't1' } } },
      ]);
      await ConsentService.applySmsKeyword('+15550100', 'OPT_IN', 'START');
      expect(mPrismaClient.notificationPreference.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: expect.objectContaining({ smsEnabled: true, tcpaConsentDate: expect.any(Date) }),
      }));
      expect(mPrismaClient.customerPhone.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { receivesSms: true } });
    });

    it('unsubscribeEmail turns email off once and is idempotent', async () => {
      mPrismaClient.customer.findUnique.mockResolvedValue({ id: 'c1', user: { tenantId: 't1' } });
      mPrismaClient.notificationPreference.findUnique.mockResolvedValueOnce(null);
      expect(await ConsentService.unsubscribeEmail('c1')).toBe(true);
      expect(mPrismaClient.notificationPreference.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: expect.objectContaining({ emailEnabled: false }),
      }));
      expect(mPrismaClient.contactLog.create).toHaveBeenCalledTimes(1);

      mPrismaClient.notificationPreference.findUnique.mockResolvedValueOnce({ emailEnabled: false });
      expect(await ConsentService.unsubscribeEmail('c1')).toBe(true);
      expect(mPrismaClient.contactLog.create).toHaveBeenCalledTimes(1);
    });

    it('unsubscribeEmail returns false for an unknown customer', async () => {
      mPrismaClient.customer.findUnique.mockResolvedValueOnce(null);
      expect(await ConsentService.unsubscribeEmail('nope')).toBe(false);
      expect(mPrismaClient.notificationPreference.upsert).not.toHaveBeenCalled();
    });

    it('emailAllowed defaults to true', async () => {
      mPrismaClient.notificationPreference.findUnique.mockResolvedValueOnce(null);
      expect(await ConsentService.emailAllowed('c1')).toBe(true);
      mPrismaClient.notificationPreference.findUnique.mockResolvedValueOnce({ emailEnabled: false });
      expect(await ConsentService.emailAllowed('c1')).toBe(false);
    });
  });

  describe('Twilio inbound SMS webhook', () => {
    it('applies STOP without needing a logged-in user', async () => {
      mPrismaClient.customerPhone.findMany.mockResolvedValueOnce([
        { id: 'p1', customerId: 'c1', customer: { user: { tenantId: 't1' } } },
      ]);
      const reply = mockReply();
      await TwilioWebhookController.handleInboundSms({ body: { From: '+15550100', Body: 'STOP', To: '+15559999' }, headers: {} } as any, reply);
      expect(mPrismaClient.notificationPreference.upsert).toHaveBeenCalled();
      expect(mPrismaClient.customerPhone.findFirst).not.toHaveBeenCalled();
      expect(reply.type).toHaveBeenCalledWith('text/xml');
      expect(reply.status).not.toHaveBeenCalled();
    });

    it('logs a normal message using the tenant of the customer, not the request', async () => {
      mPrismaClient.customerPhone.findFirst.mockResolvedValueOnce({ customerId: 'c1', customer: { user: { tenantId: 't1' } } });
      const reply = mockReply();
      await TwilioWebhookController.handleInboundSms({ body: { From: '+15550100', Body: 'Running late?', To: '+1' }, headers: {} } as any, reply);
      expect(mPrismaClient.contactLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tenantId: 't1', summary: 'Received SMS: Running late?' }) });
      expect(mPrismaClient.notificationPreference.upsert).not.toHaveBeenCalled();
      expect(reply.status).not.toHaveBeenCalled();
    });

    it('rejects requests without a valid Twilio signature when an auth token is set', async () => {
      process.env.TWILIO_AUTH_TOKEN = 'real-token';
      process.env.TWILIO_WEBHOOK_BASE_URL = 'https://api.example.com';
      const params = { From: '+15550100', Body: 'STOP' };
      const unsigned = mockReply();
      await TwilioWebhookController.handleInboundSms({ body: params, headers: {}, url: '/api/webhooks/twilio/sms' } as any, unsigned);
      expect(unsigned.status).toHaveBeenCalledWith(403);
      expect(mPrismaClient.customerPhone.findMany).not.toHaveBeenCalled();

      mPrismaClient.customerPhone.findMany.mockResolvedValueOnce([]);
      const signature = twilio.getExpectedTwilioSignature('real-token', 'https://api.example.com/api/webhooks/twilio/sms', params);
      const signed = mockReply();
      await TwilioWebhookController.handleInboundSms(
        { body: params, headers: { 'x-twilio-signature': signature }, url: '/api/webhooks/twilio/sms' } as any, signed,
      );
      expect(signed.status).not.toHaveBeenCalled();
      expect(mPrismaClient.customerPhone.findMany).toHaveBeenCalled();
    });
  });

  describe('one-click unsubscribe endpoints', () => {
    it('GET shows a confirmation form and does not unsubscribe', async () => {
      const token = signUnsubscribeToken('c1');
      const reply = mockReply();
      await showUnsubscribePage({ query: { token } } as any, reply);
      expect(reply.send).toHaveBeenCalledWith(expect.stringContaining('<form method="post"'));
      expect(mPrismaClient.customer.findUnique).not.toHaveBeenCalled();
    });

    it('POST (RFC 8058 one-click) unsubscribes', async () => {
      mPrismaClient.customer.findUnique.mockResolvedValueOnce({ id: 'c1', user: { tenantId: 't1' } });
      mPrismaClient.notificationPreference.findUnique.mockResolvedValueOnce(null);
      const reply = mockReply();
      await unsubscribe({ query: { token: signUnsubscribeToken('c1') }, body: { 'List-Unsubscribe': 'One-Click' } } as any, reply);
      expect(reply.status).not.toHaveBeenCalled();
      expect(reply.send).toHaveBeenCalledWith(expect.stringContaining('You are unsubscribed'));
    });

    it('rejects a bad token with 400 and an unknown customer with 404', async () => {
      const bad = mockReply();
      await unsubscribe({ query: { token: 'nope' } } as any, bad);
      expect(bad.status).toHaveBeenCalledWith(400);

      mPrismaClient.customer.findUnique.mockResolvedValueOnce(null);
      const missing = mockReply();
      await unsubscribe({ query: { token: signUnsubscribeToken('gone') } } as any, missing);
      expect(missing.status).toHaveBeenCalledWith(404);
    });
  });
});
