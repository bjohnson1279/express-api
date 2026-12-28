import { sqlError } from '../../shared/sqlError';
import { PrismaClient } from '../../shared/database';
import { callbackActor, CallbackActor, CallbackError } from './callbackService';
export { callbackActor, CallbackError };
const prisma = new PrismaClient();

// Feature #24: projected recurring visits and visit reminder settings. Policy (roles,
// projection rules, setting validation) lives in PostgreSQL visit_calendar_api.
export async function visitCalendarCommand(actor: CallbackActor, action: string, body: Record<string, unknown> = {}) {
  try {
    const rows = await prisma.$queryRaw<{ result: unknown }[]>`SELECT visit_calendar_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${JSON.stringify(body)}::jsonb) AS result`;
    return rows[0].result;
  } catch (error: any) {
    const code = sqlError(error).code;
    const status = ({ P0400: 400, P0401: 401, P0403: 403, P0404: 404, P0409: 409 } as Record<string, number>)[code] || (['22P02', '22007', '22008', '22023', '23502', '23514'].includes(code) ? 400 : 500);
    throw new CallbackError(status, status === 500 ? 'Visit calendar request failed' : (sqlError(error).message || 'Invalid visit calendar request').replace(/^ERROR:\s*/, ''));
  }
}
