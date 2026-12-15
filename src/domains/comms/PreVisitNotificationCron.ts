import cron from '../../shared/scheduler';
import { PrismaClient } from '../../shared/database';

const prisma = new PrismaClient();

// Feature #24: 48-hour and same-day visit reminders and service completed notices.
// The rules (tenant switches, #19 opt-outs, quiet hours, once per visit) live in the
// shared queue_visit_reminders() SQL from migration 059, which all four backends call.
export async function queueVisitReminders() {
  const rows = await prisma.$queryRaw<{ result: Record<string, number> }[]>`SELECT queue_visit_reminders() AS result`;
  return rows[0]?.result;
}

export function startPreVisitNotificationCron() {
  // Every 15 minutes, so same-day reminders and completed notices go out promptly.
  cron.schedule('*/15 * * * *', async () => {
    try {
      const queued = await queueVisitReminders();
      console.log('Visit reminders queued', queued);
    } catch (error) {
      console.error('Error queueing visit reminders:', error);
    }
  });
}
