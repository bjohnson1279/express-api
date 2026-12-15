// Feature #24: projected recurring visits and visit reminder settings. The policy lives in
// PostgreSQL visit_calendar_api; these tests cover the Fastify transport and error mapping.
const mockPrisma: any = { $queryRaw: jest.fn() };
jest.mock('../src/shared/database', () => ({ PrismaClient: jest.fn(() => mockPrisma), authenticationClient: jest.fn(() => mockPrisma) }));

const mockActor: jest.Mock = jest.fn(() => ({ id: 'u-1', tenantId: 't-1', role: 'MANAGER' }));
jest.mock('../src/domains/crm/callbackService', () => {
  const actual = jest.requireActual('../src/domains/crm/callbackService');
  return { ...actual, callbackActor: (...args: any[]) => mockActor(...args) };
});

import Fastify from 'fastify';
import visitCalendarRoutes from '../src/domains/crm/visitCalendarRoutes';
import { visitCalendarCommand } from '../src/domains/crm/visitCalendarService';
import { CallbackError } from '../src/domains/crm/callbackService';
import { requiredRoles } from '../src/shared/auth/session';

const sqlCall = (n = 0) => {
  const [strings, ...values] = mockPrisma.$queryRaw.mock.calls[n];
  return { sql: strings.join('?'), values };
};

describe('visit calendar routes', () => {
  let app: ReturnType<typeof Fastify>;
  beforeEach(async () => {
    jest.clearAllMocks();
    app = Fastify();
    await app.register(visitCalendarRoutes, { prefix: '/api/v1/visit-calendar' });
  });
  afterEach(() => app.close());

  it.each([
    ['GET', '/api/v1/visit-calendar/projected?from=2026-12-01&through=2027-01-01', 'projected', { from: '2026-12-01', through: '2027-01-01' }],
    ['GET', '/api/v1/visit-calendar/settings', 'settings', {}],
    ['PUT', '/api/v1/visit-calendar/settings', 'save_settings', { reminder_same_day: true }],
  ] as const)('%s %s calls visit_calendar_api(%s) with the verified identity', async (method, url, action, expected) => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: { ok: true } }]);
    const res = await app.inject({ method, url, headers: { authorization: 'Bearer tok' }, payload: method === 'PUT' ? { reminder_same_day: true } : undefined });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({ ok: true });
    const { sql, values } = sqlCall();
    expect(sql).toContain('visit_calendar_api(');
    expect(values.slice(0, 3)).toEqual([action, 't-1', 'u-1']);
    expect(JSON.parse(values[3])).toEqual(expected);
    expect(mockActor).toHaveBeenCalledWith('Bearer tok');
  });

  it('returns projected visits as a plain array', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: [{ id: 'projected-c-1', status: 'projected' }] }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/visit-calendar/projected?from=a&through=b' });
    expect(res.json()).toEqual([{ id: 'projected-c-1', status: 'projected' }]);
  });

  it('maps database errors to HTTP and keeps policy messages', async () => {
    mockPrisma.$queryRaw.mockRejectedValueOnce({ meta: { code: 'P0403', message: 'ERROR: Only managers can change visit reminders' } });
    const res = await app.inject({ method: 'PUT', url: '/api/v1/visit-calendar/settings', payload: {} });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'Only managers can change visit reminders' });

    mockPrisma.$queryRaw.mockRejectedValueOnce(new Error('connection lost with secret details'));
    const crash = await app.inject({ method: 'GET', url: '/api/v1/visit-calendar/settings' });
    expect(crash.statusCode).toBe(500);
    expect(crash.json()).toEqual({ error: 'Visit calendar request failed' });
  });

  it('rejects an unauthenticated request before querying', async () => {
    mockActor.mockImplementationOnce(() => {
      throw new CallbackError(401, 'Authentication required');
    });
    expect((await app.inject({ method: 'GET', url: '/api/v1/visit-calendar/projected' })).statusCode).toBe(401);
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('wraps unexpected actor errors as 500', async () => {
    mockActor.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect((await app.inject({ method: 'GET', url: '/api/v1/visit-calendar/settings' })).statusCode).toBe(500);
  });

  it('leaves authorization to PostgreSQL', () => {
    expect(requiredRoles('/api/v1/visit-calendar/projected')).toBeNull();
    expect(requiredRoles('/api/v1/visit-calendar')).toBeNull();
  });
});

describe('visitCalendarCommand error mapping', () => {
  const actor = { id: 'u1', tenantId: 't1', role: 'MANAGER' } as any;
  it.each([
    ['P0400', 400],
    ['P0401', 401],
    ['P0403', 403],
    ['P0404', 404],
    ['P0409', 409],
    ['22P02', 400],
    ['22007', 400],
    ['23514', 400],
  ])('%s -> %i', async (code, status) => {
    mockPrisma.$queryRaw.mockRejectedValueOnce({ meta: { code } });
    await expect(visitCalendarCommand(actor, 'settings')).rejects.toMatchObject({ status, message: 'Invalid visit calendar request' });
  });
  it('defaults the body to an empty object', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: [] }]);
    expect(await visitCalendarCommand(actor, 'projected')).toEqual([]);
    expect(mockPrisma.$queryRaw.mock.calls.at(-1)[4]).toBe('{}');
  });
});
