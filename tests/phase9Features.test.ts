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
import { fleetRoutes, triageRoutes, voipRoutes, offlineSyncRoutes } from '../src/domains/crm/phase9Routes';

describe('Express Phase 9 Remaining Features (#26, #30, #31, #32)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes fleet, triage, voip, and offline-sync endpoints to their canonical PG RPCs', async () => {
    const app = Fastify();
    app.register(fleetRoutes, { prefix: '/api/v1/fleet' });
    app.register(triageRoutes, { prefix: '/api/v1/triage' });
    app.register(voipRoutes, { prefix: '/api/v1/voip' });
    app.register(offlineSyncRoutes, { prefix: '/api/v1/offline-sync' });
    await app.ready();

    const headers = { authorization: 'Bearer tok' };

    mQueryRaw.mockResolvedValueOnce([{ result: { total_vehicles: 3, maintenance_alerts: 1 } }]);
    const fleetRes = await app.inject({ method: 'GET', url: '/api/v1/fleet/dashboard', headers });
    expect(fleetRes.statusCode).toBe(200);
    expect(fleetRes.json().total_vehicles).toBe(3);

    mQueryRaw.mockResolvedValueOnce([{ result: { detected_intent: 'BOOKING', reply: 'Booked' } }]);
    const triageRes = await app.inject({ method: 'POST', url: '/api/v1/triage/message', headers, payload: { message: 'Book service' } });
    expect(triageRes.statusCode).toBe(200);
    expect(triageRes.json().detected_intent).toBe('BOOKING');

    mQueryRaw.mockResolvedValueOnce([{ result: { webrtc_enabled: true } }]);
    const voipRes = await app.inject({ method: 'GET', url: '/api/v1/voip/config', headers });
    expect(voipRes.statusCode).toBe(200);
    expect(voipRes.json().webrtc_enabled).toBe(true);

    mQueryRaw.mockResolvedValueOnce([{ result: { applied_count: 1, deduped_count: 0 } }]);
    const syncRes = await app.inject({ method: 'POST', url: '/api/v1/offline-sync/events', headers, payload: { events: [] } });
    expect(syncRes.statusCode).toBe(200);
    expect(syncRes.json().applied_count).toBe(1);

    await app.close();
  });
});
