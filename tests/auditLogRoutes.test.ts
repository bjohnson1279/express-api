const mockQueryRawUnsafe = jest.fn();

jest.mock('../src/shared/database', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    $queryRawUnsafe: mockQueryRawUnsafe,
  })),
}));

import { getAuditLogs } from '../src/shared/auditLogRoutes';

function makeReply() {
  const res: any = { statusCode: 200, body: undefined };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.send = jest.fn((payload: any) => {
    res.body = payload;
    return res;
  });
  return res;
}

describe('Express GET /api/v1/audit-logs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401 and invalid entityId with 400', async () => {
    const r401 = makeReply();
    await getAuditLogs({ query: {} } as any, r401);
    expect(r401.statusCode).toBe(401);

    const r400 = makeReply();
    await getAuditLogs({ user: { tenantId: '11111111-1111-1111-1111-111111111111' }, query: { entityId: 'bad-id' } } as any, r400);
    expect(r400.statusCode).toBe(400);
  });

  it('returns normalized tenant-scoped audit logs with optional entity filters and limit clamping', async () => {
    mockQueryRawUnsafe.mockResolvedValueOnce([
      {
        id: 'a1',
        tenant_id: '11111111-1111-1111-1111-111111111111',
        actor_id: 'u1',
        actor_role: 'MANAGER',
        action: 'PATCH',
        entity_type: 'Customer',
        entity_id: '22222222-2222-2222-2222-222222222222',
        new_values: { status: 'ACTIVE' },
        ip_address: '127.0.0.1',
        user_agent: 'jest',
        created_at: '2026-11-29T10:00:00Z',
      },
    ]);

    const reply = makeReply();
    await getAuditLogs(
      {
        user: { tenantId: '11111111-1111-1111-1111-111111111111' },
        query: { entityType: 'Customer', entityId: '22222222-2222-2222-2222-222222222222', limit: '500' },
      } as any,
      reply
    );

    expect(reply.statusCode).toBe(200);
    expect(mockQueryRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('FROM audit_logs'),
      '11111111-1111-1111-1111-111111111111',
      'Customer',
      '22222222-2222-2222-2222-222222222222',
      200
    );
    expect(reply.body).toEqual([
      expect.objectContaining({ id: 'a1', actorRole: 'MANAGER', entityType: 'Customer', newValues: { status: 'ACTIVE' } }),
    ]);
  });

  it('returns 500 on query error', async () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockQueryRawUnsafe.mockRejectedValueOnce(new Error('db fail'));
    const reply = makeReply();
    await getAuditLogs({ user: { tenantId: '11111111-1111-1111-1111-111111111111' }, query: {} } as any, reply);
    expect(reply.statusCode).toBe(500);
    errSpy.mockRestore();
  });
});
