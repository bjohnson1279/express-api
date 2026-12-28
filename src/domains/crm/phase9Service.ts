import { sqlError } from '../../shared/sqlError';
import { PrismaClient } from '../../shared/database';
import { callbackActor, CallbackActor, CallbackError } from './callbackService';
export { callbackActor, CallbackError };

const prisma = new PrismaClient();
const ALLOWED_RPCS = new Set(['fleet_api', 'triage_api', 'voip_api', 'offline_sync_api']);

export async function phase9Command(
  rpc: 'fleet_api' | 'triage_api' | 'voip_api' | 'offline_sync_api',
  actor: CallbackActor,
  action: string,
  body: Record<string, unknown> = {}
) {
  if (!ALLOWED_RPCS.has(rpc)) {
    throw new CallbackError(400, 'Unknown Phase 9 RPC');
  }
  try {
    let rows: { result: unknown }[];
    if (rpc === 'fleet_api') {
      rows = await prisma.$queryRaw<{ result: unknown }[]>`SELECT fleet_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${JSON.stringify(body)}::jsonb) AS result`;
    } else if (rpc === 'triage_api') {
      rows = await prisma.$queryRaw<{ result: unknown }[]>`SELECT triage_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${JSON.stringify(body)}::jsonb) AS result`;
    } else if (rpc === 'voip_api') {
      rows = await prisma.$queryRaw<{ result: unknown }[]>`SELECT voip_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${JSON.stringify(body)}::jsonb) AS result`;
    } else {
      rows = await prisma.$queryRaw<{ result: unknown }[]>`SELECT offline_sync_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${JSON.stringify(body)}::jsonb) AS result`;
    }
    return rows[0].result;
  } catch (error: any) {
    const code = sqlError(error).code;
    const status = ({ P0400: 400, P0401: 401, P0403: 403, P0404: 404, P0409: 409, P0503: 503 } as Record<string, number>)[code]
      || (['22P02', '22007', '22008', '22023', '23502', '23514'].includes(code) ? 400 : code === '23505' ? 409 : 500);
    throw new CallbackError(
      status,
      status === 500 ? 'Operation failed' : (sqlError(error).message || 'Invalid request').replace(/^ERROR:\s*/, '')
    );
  }
}
