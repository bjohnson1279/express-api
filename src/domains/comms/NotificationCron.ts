import cron from '../../shared/scheduler';
import { PrismaClient } from '../../shared/database';
import { NotificationService } from './NotificationService';

const prisma = new PrismaClient();
const notificationService = new NotificationService();

export function isWithinQuietHours(start?: string | Date | null, end?: string | Date | null, now: Date = new Date()): boolean {
  if (!start || !end) return false;
  const toMinutes = (val: string | Date): number | null => {
    if (val instanceof Date) return val.getUTCHours() * 60 + val.getUTCMinutes();
    const parts = String(val).split(':');
    const h = Number(parts[0]);
    const m = Number(parts[1] ?? 0);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === null || e === null || s === e) return false;
  const cur = now.getUTCHours() * 60 + now.getUTCMinutes();
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

export async function processNotificationQueue() {
  console.log('Running notification queue processor...');
  
  try {
      const pendingNotifications = await prisma.notificationQueue.findMany({
        where: {
          status: 'pending',
          scheduledFor: {
            lte: new Date() // Only process past or present scheduled notifications
          }
        },
        take: 50 // Process in batches to avoid overwhelming the system
      });

      for (const notification of pendingNotifications) {
        // Mark as processing to avoid duplicate processing if cron overlaps
        await prisma.notificationQueue.update({
          where: { id: notification.id },
          data: { status: 'processing' }
        });

        let success = false;
        let errorLog = null;

        try {
          // Check Customer Preferences first
          const prefs = await prisma.notificationPreference.findUnique({
            where: { customerId: notification.customerId }
          });

          if (isWithinQuietHours((prefs as any)?.quietHoursStart, (prefs as any)?.quietHoursEnd)) {
            await prisma.notificationQueue.update({
              where: { id: notification.id },
              data: { status: 'pending' }
            });
            continue;
          }

          // Default is true if no record exists
          const smsEnabled = prefs?.smsEnabled ?? true;
          const emailEnabled = prefs?.emailEnabled ?? true;
          const voiceEnabled = prefs?.voiceEnabled ?? false;

          let skipped = false;

          if (notification.channel === 'SMS') {
            if (smsEnabled) {
              await notificationService.sendSMS(notification.contactTarget, notification.messageContent);
            } else { skipped = true; }
          } else if (notification.channel === 'VOICE') {
            if (voiceEnabled) {
              await notificationService.sendRobocall(notification.contactTarget, notification.messageContent);
            } else { skipped = true; }
          } else if (notification.channel === 'EMAIL') {
            if (emailEnabled) {
              await notificationService.sendEmail(
                notification.contactTarget,
                notification.subject || 'Servicing CRM Update',
                notification.messageContent,
                undefined,
                { customerId: notification.customerId }
              );
            } else { skipped = true; }
          }
          
          if (skipped) {
            errorLog = 'Opted out';
            success = true; // Mark success but note they opted out
          } else {
            success = true;
          }
        } catch (err: any) {
          errorLog = err.message;
        }

        // Update final status
        await prisma.notificationQueue.update({
          where: { id: notification.id },
          data: {
            status: (success && errorLog === 'Opted out') ? 'skipped' : (success ? 'completed' : 'failed'),
            processedAt: new Date(),
            errorLog
          }
        });
      }
    } catch (error) {
      console.error('Error in notification cron:', error);
    }
}

export function startNotificationCron() {
  // Run every minute
  cron.schedule('* * * * *', processNotificationQueue);
}
