import { sqlError } from '../../shared/sqlError';
import { PrismaClient } from '../../shared/database';
import { CallbackActor, CallbackError } from '../crm/callbackService';
import { eventBus } from '../comms/eventBus';

const prisma = new PrismaClient();

export function getMinNoticeHours(): number {
  const parsed = Number(process.env.BOOKING_MIN_NOTICE_HOURS ?? '24');
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 24;
}

const list = (value?: string) => String(value ?? '').split(',').map(item => item.trim()).filter(Boolean);

export function getBlackoutDates(): Set<string> {
  return new Set(list(process.env.BOOKING_BLACKOUT_DATES));
}

/** Weekdays customers can book online, 1 = Monday to 7 = Sunday. */
export function getOpenDays(): number[] {
  const days = list(process.env.BOOKING_OPEN_DAYS).map(Number).filter(day => Number.isInteger(day) && day >= 1 && day <= 7);
  return days.length ? days : [1, 2, 3, 4, 5];
}

export type CustomerBookingAction = 'slots' | 'create' | 'changeable' | 'reschedule' | 'cancel';

// A signed-in customer's booking. Who may book, move or cancel what, and when, is decided
// in PostgreSQL booking_api; only the fields a customer may choose are passed on.
export async function customerBooking(actor: CallbackActor, action: CustomerBookingAction, input: Record<string, unknown> = {}) {
  const body = JSON.stringify({ id: input.jobId, property_id: input.propertyId, date: input.date, time: input.time, notes: input.notes });
  const rules = JSON.stringify({
    min_notice_hours: getMinNoticeHours(),
    blackout_dates: [...getBlackoutDates()],
    open_days: getOpenDays(),
  });
  try {
    const rows = await prisma.$queryRaw<{ result: any }[]>`SELECT booking_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${body}::jsonb,${rules}::jsonb) AS result`;
    const { result } = rows[0];
    // Open dispatch boards reload, so nobody assigns a visit that has just moved or been cancelled.
    if (['create', 'reschedule', 'cancel'].includes(action)) {
      void Promise.resolve(eventBus.broadcast('tech_updated', { jobId: result.id }, actor.tenantId)).catch(console.error);
    }
    return result;
  } catch (error) {
    const { code, message } = sqlError(error);
    const status = ({ P0400: 400, P0401: 401, P0403: 403, P0404: 404, P0409: 409 } as Record<string, number>)[code];
    if (!status) console.error(error);
    throw new CallbackError(status ?? 500, status ? message.replace(/^ERROR:\s*/, '') : 'Booking failed');
  }
}
