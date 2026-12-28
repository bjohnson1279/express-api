import { sqlError } from '../../shared/sqlError';
import { PrismaClient } from '../../shared/database';
import { callbackActor, CallbackActor, CallbackError } from './callbackService';
export { callbackActor, CallbackError };
const prisma = new PrismaClient();

// Feature #27: OSHA/EPA safety checklists. Policy (roles, applicability, the PPE photo
// rule and the job start gate) lives in PostgreSQL safety_api; this only adapts transport.
export async function safetyCommand(actor: CallbackActor, action: string, body: Record<string, unknown> = {}) {
  try {
    const rows = await prisma.$queryRaw<{ result: unknown }[]>`SELECT safety_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${JSON.stringify(body)}::jsonb) AS result`;
    return rows[0].result;
  } catch (error: any) {
    const code = sqlError(error).code;
    const status = ({ P0400: 400, P0401: 401, P0403: 403, P0404: 404, P0409: 409, P0503: 503 } as Record<string, number>)[code] || (['22P02', '22007', '22008', '22023', '23502', '23514'].includes(code) ? 400 : code === '23505' ? 409 : 500);
    throw new CallbackError(status, status === 500 ? 'Safety request failed' : (sqlError(error).message || 'Invalid safety request').replace(/^ERROR:\s*/, ''));
  }
}
