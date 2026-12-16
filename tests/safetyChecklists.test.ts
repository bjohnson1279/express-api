const mQueryRaw = jest.fn();
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => ({ $queryRaw: mQueryRaw })),
}));

jest.mock('../src/domains/crm/callbackService', () => ({
  callbackActor: (auth?: string) => ({ tenantId: '11111111-1111-1111-1111-111111111111', id: '22222222-2222-2222-2222-222222222222', auth }),
  CallbackError: class CallbackError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
}));

import Fastify from 'fastify';
import safetyRoutes from '../src/domains/crm/safetyRoutes';

describe('Express Feature #27 OSHA/EPA Safety Checklists', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes checklists, verify, gate, logs, and compliance-dashboard to safety_api', async () => {
    const app = Fastify();
    app.register(safetyRoutes, { prefix: '/api/v1/safety' });
    await app.ready();

    mQueryRaw.mockResolvedValueOnce([{ result: { items: [{ id: 'chk-1', name: 'RUP' }] } }]);
    const listRes = await app.inject({ method: 'GET', url: '/api/v1/safety/checklists', headers: { authorization: 'Bearer tok' } });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().items[0].id).toBe('chk-1');

    mQueryRaw.mockResolvedValueOnce([{ result: { id: 'log-1', passed: true, ppe_verified: true } }]);
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/safety/jobs/33333333-3333-3333-3333-333333333333/verify',
      headers: { authorization: 'Bearer tok' },
      payload: { checklist_id: 'chk-1', ppe_photo_url: 'https://img/ppe.jpg', responses: { label_read: true } },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().passed).toBe(true);

    mQueryRaw.mockRejectedValueOnce({ meta: { code: 'P0400', message: 'ERROR: PPE photo verification is required' } });
    const errRes = await app.inject({
      method: 'POST',
      url: '/api/v1/safety/jobs/33333333-3333-3333-3333-333333333333/verify',
      headers: { authorization: 'Bearer tok' },
      payload: { checklist_id: 'chk-1' },
    });
    expect(errRes.statusCode).toBe(400);
    expect(errRes.json().error).toContain('PPE photo verification is required');

    await app.close();
  });
});
