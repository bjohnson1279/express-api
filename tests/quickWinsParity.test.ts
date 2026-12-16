const mPrismaClient: any = {
  customerPhone: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
  contactLog: { create: jest.fn() },
  notificationPreference: { upsert: jest.fn() },
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mPrismaClient),
}));

jest.mock('../src/domains/comms/eventBus', () => ({
  eventBus: { broadcast: jest.fn() },
}));

import { TwilioWebhookController } from '../src/domains/comms/TwilioWebhookController';

function mockReply() {
  const res: any = {
    status: jest.fn(),
    send: jest.fn(),
    header: jest.fn(),
    type: jest.fn(),
  };
  res.status.mockReturnValue(res);
  res.header.mockReturnValue(res);
  res.type.mockReturnValue(res);
  return res;
}

describe('Express Quick-Win Parity Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('TwilioWebhookController opts out customer on STOP keyword and returns confirmation TwiML', async () => {
    mPrismaClient.customerPhone.findMany.mockResolvedValueOnce([
      {
        id: 'phone-1',
        customerId: 'cust-stop',
        customer: { user: { tenantId: 't-1' } },
      },
    ]);
    mPrismaClient.customerPhone.update.mockResolvedValueOnce({});
    mPrismaClient.contactLog.create.mockResolvedValueOnce({});
    mPrismaClient.notificationPreference.upsert.mockResolvedValueOnce({});

    const reply = mockReply();
    await TwilioWebhookController.handleInboundSms(
      { body: { From: '+15550199', Body: 'unsubscribe', To: '+15559999' }, user: { tenantId: 't-1' } } as any,
      reply
    );

    expect(mPrismaClient.notificationPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { customerId: 'cust-stop' },
        update: expect.objectContaining({ smsEnabled: false }),
      })
    );
    expect(reply.type).toHaveBeenCalledWith('text/xml');
    expect(reply.send).toHaveBeenCalledWith(expect.stringContaining('<Response'));
  });

  it('TwilioWebhookController does not opt out on regular inbound SMS', async () => {
    mPrismaClient.customerPhone.findFirst.mockResolvedValueOnce({
      customerId: 'cust-ok',
      customer: { user: { tenantId: 't-1' } },
    });
    mPrismaClient.contactLog.create.mockResolvedValueOnce({});

    const reply = mockReply();
    await TwilioWebhookController.handleInboundSms(
      { body: { From: '+15550199', Body: 'See you tomorrow', To: '+15559999' }, user: { tenantId: 't-1' } } as any,
      reply
    );

    expect(mPrismaClient.notificationPreference.upsert).not.toHaveBeenCalled();
    expect(reply.send).toHaveBeenCalledWith(expect.not.stringContaining('unsubscribed'));
  });
});
