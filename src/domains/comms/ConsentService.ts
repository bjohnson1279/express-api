import { PrismaClient } from '../../shared/database';
import { SmsKeywordAction } from './optOut';

const prisma = new PrismaClient();

// Feature #19: records SMS keyword and email unsubscribe consent changes.
// Every change is written to notification_preferences (what the senders check)
// and to contact_logs (the dated record of who revoked or gave consent, and how).
export class ConsentService {
  /**
   * Applies STOP / START from an inbound SMS to every customer that uses the
   * sending number, across tenants: a STOP to a shared Twilio number revokes
   * consent for that number everywhere. Returns the affected customer ids.
   */
  static async applySmsKeyword(phoneNumber: string, action: SmsKeywordAction, keyword: string): Promise<string[]> {
    const phones = await prisma.customerPhone.findMany({
      where: { phoneNumber },
      include: { customer: { include: { user: { select: { tenantId: true } } } } },
    });

    const now = new Date();
    const optIn = action === 'OPT_IN';
    const affected: string[] = [];

    for (const phone of phones) {
      const tenantId = phone.customer?.user?.tenantId;
      if (!tenantId) continue;

      await prisma.notificationPreference.upsert({
        where: { customerId: phone.customerId },
        create: optIn
          ? { customerId: phone.customerId, smsEnabled: true, tcpaConsentDate: now }
          : { customerId: phone.customerId, smsEnabled: false, optOutTimestamp: now },
        update: optIn
          ? { smsEnabled: true, tcpaConsentDate: now, updatedAt: now }
          : { smsEnabled: false, optOutTimestamp: now, updatedAt: now },
      });
      await prisma.customerPhone.update({ where: { id: phone.id }, data: { receivesSms: optIn } });
      await prisma.contactLog.create({
        data: {
          tenantId,
          customerId: phone.customerId,
          channel: 'SMS',
          direction: 'INBOUND',
          summary: optIn
            ? `SMS opt-in: customer replied "${keyword}" from ${phoneNumber}`
            : `SMS opt-out: customer replied "${keyword}" from ${phoneNumber}`,
        },
      });
      affected.push(phone.customerId);
    }
    return affected;
  }

  /** Turns off email for a customer. Idempotent: a repeat click changes nothing. */
  static async unsubscribeEmail(customerId: string): Promise<boolean> {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: { user: { select: { tenantId: true } } },
    });
    const tenantId = customer?.user?.tenantId;
    if (!customer || !tenantId) return false;

    const existing = await prisma.notificationPreference.findUnique({ where: { customerId } });
    if (existing && existing.emailEnabled === false) return true;

    const now = new Date();
    await prisma.notificationPreference.upsert({
      where: { customerId },
      create: { customerId, emailEnabled: false, optOutTimestamp: now },
      update: { emailEnabled: false, optOutTimestamp: now, updatedAt: now },
    });
    await prisma.contactLog.create({
      data: {
        tenantId,
        customerId,
        channel: 'EMAIL',
        direction: 'INBOUND',
        summary: 'Email opt-out: customer used the one-click unsubscribe link',
      },
    });
    return true;
  }

  /** True unless the customer has turned email off. Default is on when no record exists. */
  static async emailAllowed(customerId: string): Promise<boolean> {
    const prefs = await prisma.notificationPreference.findUnique({ where: { customerId } });
    return prefs?.emailEnabled ?? true;
  }
}
