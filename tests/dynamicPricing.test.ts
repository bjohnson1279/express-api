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
import pricingRoutes from '../src/domains/crm/pricingRoutes';

describe('Express Feature #28 Dynamic Pricing Engine', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes rules, recommend, and margin-analytics to pricing_api', async () => {
    const app = Fastify();
    app.register(pricingRoutes, { prefix: '/api/v1/pricing' });
    await app.ready();

    mQueryRaw.mockResolvedValueOnce([{ result: { items: [{ service_type: 'TERMITE_BARRIER', base_price: 200 }] } }]);
    const rulesRes = await app.inject({ method: 'GET', url: '/api/v1/pricing/rules', headers: { authorization: 'Bearer tok' } });
    expect(rulesRes.statusCode).toBe(200);
    expect(rulesRes.json().items[0].service_type).toBe('TERMITE_BARRIER');

    mQueryRaw.mockResolvedValueOnce([{ result: { base_price: 200, recommended_price: 260, estimated_margin_pct: 65.38 } }]);
    const recRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/recommend',
      headers: { authorization: 'Bearer tok' },
      payload: { service_type: 'TERMITE_BARRIER', distance_miles: 20, pest_risk_score: 80 },
    });
    expect(recRes.statusCode).toBe(200);
    expect(recRes.json().recommended_price).toBe(260);

    mQueryRaw.mockResolvedValueOnce([{ result: { total_evaluations: 1, avg_margin_pct: 65.38 } }]);
    const statsRes = await app.inject({ method: 'GET', url: '/api/v1/pricing/margin-analytics', headers: { authorization: 'Bearer tok' } });
    expect(statsRes.statusCode).toBe(200);
    expect(statsRes.json().total_evaluations).toBe(1);

    await app.close();
  });
});
