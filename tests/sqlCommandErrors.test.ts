const mQueryRaw = jest.fn();
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => ({ $queryRaw: mQueryRaw })),
}));

import { phase9Command, CallbackError } from '../src/domains/crm/phase9Service';
import { pricingCommand } from '../src/domains/crm/pricingService';
import { inventoryScanCommand } from '../src/domains/crm/inventoryScanService';

const actor = { tenantId: '11111111-1111-1111-1111-111111111111', id: '22222222-2222-2222-2222-222222222222' } as any;
const pgError = (code?: string, message?: string) => Object.assign(new Error('db'), { meta: code ? { code, message } : undefined });

const commands: [string, (action: string, body?: Record<string, unknown>) => Promise<unknown>, string, string][] = [
  ['phase9 fleet', (a, b) => phase9Command('fleet_api', actor, a, b), 'Operation failed', 'Invalid request'],
  ['pricing', (a, b) => pricingCommand(actor, a, b), 'Pricing request failed', 'Invalid pricing request'],
  ['inventory scan', (a, b) => inventoryScanCommand(actor, a, b), 'Inventory scan request failed', 'Invalid inventory scan request'],
];

describe('canonical SQL command error mapping', () => {
  beforeEach(() => mQueryRaw.mockReset());

  it.each(['fleet_api', 'triage_api', 'voip_api', 'offline_sync_api'] as const)('phase9 routes %s to its RPC', async (rpc) => {
    mQueryRaw.mockResolvedValueOnce([{ result: { rpc } }]);
    await expect(phase9Command(rpc, actor, 'dashboard')).resolves.toEqual({ rpc });
  });

  it('phase9 rejects an unknown RPC before touching the database', async () => {
    await expect(phase9Command('bogus_api' as any, actor, 'x')).rejects.toMatchObject({ status: 400, message: 'Unknown Phase 9 RPC' });
    expect(mQueryRaw).not.toHaveBeenCalled();
  });

  describe.each(commands)('%s', (_name, run, failed, invalid) => {
    it('returns the RPC result with a default body', async () => {
      mQueryRaw.mockResolvedValueOnce([{ result: { ok: true } }]);
      await expect(run('list')).resolves.toEqual({ ok: true });
    });

    it.each([
      ['P0400', 400], ['P0401', 401], ['P0403', 403], ['P0404', 404], ['P0409', 409], ['P0503', 503],
      ['22P02', 400], ['22007', 400], ['22008', 400], ['22023', 400], ['23502', 400], ['23514', 400], ['23505', 409],
    ])('maps %s to HTTP %i and strips the ERROR prefix', async (code, status) => {
      mQueryRaw.mockRejectedValueOnce(pgError(code, 'ERROR:  Bad input'));
      await expect(run('save', { a: 1 })).rejects.toMatchObject({ status, message: 'Bad input' });
    });

    it('uses a generic message when the database gives none', async () => {
      mQueryRaw.mockRejectedValueOnce(pgError('P0400'));
      await expect(run('save')).rejects.toMatchObject({ status: 400, message: invalid });
    });

    it('hides unexpected failures behind a 500', async () => {
      mQueryRaw.mockRejectedValueOnce(pgError('XX000', 'secret detail'));
      await expect(run('save')).rejects.toMatchObject({ status: 500, message: failed });
      mQueryRaw.mockRejectedValueOnce(undefined);
      const error = await run('save').catch(e => e);
      expect(error).toBeInstanceOf(CallbackError);
      expect(error).toMatchObject({ status: 500, message: failed });
    });
  });
});
