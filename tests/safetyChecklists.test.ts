// Feature #27: OSHA/EPA safety checklists. The policy lives in PostgreSQL safety_api;
// these tests cover the Fastify transport and the SQLSTATE -> HTTP mapping.
const mockPrisma: any = { $queryRaw: jest.fn() };
jest.mock('../src/shared/database', () => ({ PrismaClient: jest.fn(() => mockPrisma), authenticationClient: jest.fn(() => mockPrisma) }));

const mockActor: jest.Mock = jest.fn(() => ({ id: 'u-1', tenantId: 't-1', role: 'TECHNICIAN' }));
jest.mock('../src/domains/crm/callbackService', () => {
  const actual = jest.requireActual('../src/domains/crm/callbackService');
  return { ...actual, callbackActor: (...args: any[]) => mockActor(...args) };
});

import Fastify from 'fastify';
import safetyRoutes, { SAFETY_BODY_LIMIT } from '../src/domains/crm/safetyRoutes';
import { safetyCommand } from '../src/domains/crm/safetyService';
import { CallbackError } from '../src/domains/crm/callbackService';
import { requiredRoles } from '../src/shared/auth/session';

const sqlCall = (n = 0) => {
  const [strings, ...values] = mockPrisma.$queryRaw.mock.calls[n];
  return { sql: strings.join('?'), values };
};

describe('safety checklist routes', () => {
  let app: ReturnType<typeof Fastify>;
  beforeEach(async () => {
    jest.clearAllMocks();
    app = Fastify();
    await app.register(safetyRoutes, { prefix: '/api/v1/safety' });
  });
  afterEach(() => app.close());

  it.each([
    ['GET', '/api/v1/safety/checklists', 'checklists', {}],
    ['POST', '/api/v1/safety/checklists', 'save_checklist', {}],
    ['POST', '/api/v1/safety/checklists/c-1', 'save_checklist', { id: 'c-1' }],
    ['GET', '/api/v1/safety/jobs/j-1/requirements?product_ids=p-1,p-2', 'requirements', { job_id: 'j-1', product_ids: 'p-1,p-2' }],
    ['POST', '/api/v1/safety/jobs/j-1/logs', 'submit', { job_id: 'j-1' }],
    ['GET', '/api/v1/safety/logs?limit=5', 'logs', { limit: '5' }],
    ['GET', '/api/v1/safety/logs/l-1', 'log', { id: 'l-1' }],
    ['GET', '/api/v1/safety/summary', 'summary', {}],
  ] as const)('%s %s calls safety_api(%s) with the verified identity', async (method, url, action, expected) => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: { ok: true } }]);
    const res = await app.inject({
      method,
      url,
      headers: { authorization: 'Bearer tok' },
      payload: method === 'POST' ? { tenant_id: 'forged' } : undefined,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({ ok: true });
    const { sql, values } = sqlCall();
    expect(sql).toContain('safety_api(');
    expect(values.slice(0, 3)).toEqual([action, 't-1', 'u-1']);
    expect(JSON.parse(values[3])).toMatchObject(expected);
    expect(mockActor).toHaveBeenCalledWith('Bearer tok');
  });

  it('route parameters win over forged body ids', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: {} }]);
    await app.inject({ method: 'POST', url: '/api/v1/safety/jobs/j-1/logs', payload: { job_id: 'forged' } });
    expect(JSON.parse(sqlCall().values[3]).job_id).toBe('j-1');
  });

  it('accepts a PPE photo larger than the default 1 MB body limit', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: { ok: true } }]);
    const photo = 'data:image/jpeg;base64,' + 'A'.repeat(1_500_000);
    const res = await app.inject({ method: 'POST', url: '/api/v1/safety/jobs/j-1/logs', payload: { ppe_photo_data_url: photo } });
    expect(res.statusCode).toBe(200);
    expect(SAFETY_BODY_LIMIT).toBeGreaterThan(2_000_000);
  });

  it('maps database errors to HTTP and keeps policy messages', async () => {
    mockPrisma.$queryRaw.mockRejectedValueOnce({ meta: { code: 'P0409', message: 'ERROR: Complete the safety checklist before starting this job' } });
    const res = await app.inject({ method: 'POST', url: '/api/v1/safety/jobs/j-1/logs', payload: {} });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'Complete the safety checklist before starting this job' });

    mockPrisma.$queryRaw.mockRejectedValueOnce(new Error('connection lost with secret details'));
    const crash = await app.inject({ method: 'GET', url: '/api/v1/safety/summary' });
    expect(crash.statusCode).toBe(500);
    expect(crash.json()).toEqual({ error: 'Safety request failed' });
  });

  it('rejects an unauthenticated request before querying', async () => {
    mockActor.mockImplementationOnce(() => {
      throw new CallbackError(401, 'Authentication required');
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/safety/checklists' });
    expect(res.statusCode).toBe(401);
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('wraps unexpected actor errors as 500', async () => {
    mockActor.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect((await app.inject({ method: 'GET', url: '/api/v1/safety/checklists' })).statusCode).toBe(500);
  });

  it('leaves authorization to PostgreSQL', () => {
    expect(requiredRoles('/api/v1/safety/checklists')).toBeNull();
    expect(requiredRoles('/api/v1/safety')).toBeNull();
  });
});

describe('safetyCommand error mapping', () => {
  const actor = { id: 'u1', tenantId: 't1', role: 'MANAGER' } as any;
  it.each([
    ['P0400', 400],
    ['P0401', 401],
    ['P0403', 403],
    ['P0404', 404],
    ['P0503', 503],
    ['22P02', 400],
    ['22007', 400],
    ['23514', 400],
    ['23505', 409],
  ])('%s -> %i', async (code, status) => {
    mockPrisma.$queryRaw.mockRejectedValueOnce({ meta: { code } });
    await expect(safetyCommand(actor, 'checklists')).rejects.toMatchObject({ status, message: 'Invalid safety request' });
  });
  it('defaults the body to an empty object', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ result: [] }]);
    expect(await safetyCommand(actor, 'checklists')).toEqual([]);
    expect(mockPrisma.$queryRaw.mock.calls.at(-1)[4]).toBe('{}');
  });
});
