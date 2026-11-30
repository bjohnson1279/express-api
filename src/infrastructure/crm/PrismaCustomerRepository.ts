import { PrismaClient } from '../../shared/database';
import { Customer } from '../../domain/crm/entities/Customer';
import { Property } from '../../domain/crm/entities/Property';
import { EmailAddress } from '../../domain/crm/valueObjects/EmailAddress';
import { PhoneNumber } from '../../domain/crm/valueObjects/PhoneNumber';
import { Address } from '../../domain/crm/valueObjects/Address';
import { CommunicationPreferences } from '../../domain/crm/valueObjects/CommunicationPreferences';
import { HealthScore } from '../../domain/crm/valueObjects/HealthScore';
import { ICustomerRepository } from '../../domain/crm/repositories/ICustomerRepository';

export class PrismaCustomerRepository implements ICustomerRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async findById(id: string, tenantId?: string): Promise<Customer | null> {
    const where: any = { id };
    if (tenantId) {
      where.user = { tenantId };
    }

    const row = await this.prisma.customer.findFirst({
      where,
      include: {
        user: true,
        properties: true,
        NotificationPreference: true,
        healthScore: {
          orderBy: { calculatedAt: 'desc' },
          take: 1
        },
        phones: true,
        emails: true
      }
    });

    if (!row) return null;
    return this.mapToDomain(row, tenantId);
  }

  public async findAll(tenantId?: string): Promise<Customer[]> {
    const where: any = {};
    if (tenantId) {
      where.user = { tenantId };
    }

    const rows = await this.prisma.customer.findMany({
      where,
      include: {
        user: true,
        properties: true,
        NotificationPreference: true,
        healthScore: {
          orderBy: { calculatedAt: 'desc' },
          take: 1
        },
        phones: true,
        emails: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(row => this.mapToDomain(row, tenantId));
  }

  public async save(customer: Customer): Promise<void> {
    // 1. Update customer root
    await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        name: customer.name
      }
    });

    // 2. Persist communication preferences if present
    const prefs = customer.preferences;
    await this.prisma.notificationPreference.upsert({
      where: { customerId: customer.id },
      update: {
        smsEnabled: prefs.smsEnabled,
        emailEnabled: prefs.emailEnabled,
        voiceEnabled: prefs.voiceEnabled,
        pushEnabled: prefs.pushEnabled,
        quietHoursStart: prefs.quietHoursStart ? new Date(`1970-01-01T${prefs.quietHoursStart}Z`) : undefined,
        quietHoursEnd: prefs.quietHoursEnd ? new Date(`1970-01-01T${prefs.quietHoursEnd}Z`) : undefined,
        optOutTimestamp: prefs.optOutTimestamp || null
      },
      create: {
        customerId: customer.id,
        smsEnabled: prefs.smsEnabled,
        emailEnabled: prefs.emailEnabled,
        voiceEnabled: prefs.voiceEnabled,
        pushEnabled: prefs.pushEnabled,
        quietHoursStart: prefs.quietHoursStart ? new Date(`1970-01-01T${prefs.quietHoursStart}Z`) : undefined,
        quietHoursEnd: prefs.quietHoursEnd ? new Date(`1970-01-01T${prefs.quietHoursEnd}Z`) : undefined,
        optOutTimestamp: prefs.optOutTimestamp || null
      }
    });

    // 3. Persist health score if updated
    if (customer.healthScore) {
      await this.prisma.customerHealthScore.create({
        data: {
          customerId: customer.id,
          score: customer.healthScore.score,
          riskLevel: customer.healthScore.riskLevel,
          factors: customer.healthScore.factors as any,
          calculatedAt: customer.healthScore.calculatedAt
        }
      });
    }
  }

  private mapToDomain(row: any, fallbackTenantId?: string): Customer {
    const tenantId = row.user?.tenantId || fallbackTenantId || '';
    
    // Resolve email
    let email: EmailAddress | undefined;
    if (row.user?.email) {
      try {
        email = new EmailAddress(row.user.email);
      } catch {
        // Fallback or ignore malformed
      }
    } else if (row.emails && row.emails.length > 0 && row.emails[0].emailAddress) {
      try {
        email = new EmailAddress(row.emails[0].emailAddress);
      } catch {
        // Ignore
      }
    }

    // Resolve phone
    let phone: PhoneNumber | undefined;
    if (row.phones && row.phones.length > 0 && row.phones[0].phoneNumber) {
      try {
        phone = new PhoneNumber(row.phones[0].phoneNumber);
      } catch {
        // Ignore
      }
    }

    // Map properties
    const properties = (row.properties || []).map((p: any) =>
      new Property(
        p.id,
        p.customerId,
        new Address(p.address || '', p.city || '', p.state || '', p.zipCode || '')
      )
    );

    // Map communication preferences
    let preferences: CommunicationPreferences | undefined;
    if (row.NotificationPreference) {
      const np = row.NotificationPreference;
      preferences = new CommunicationPreferences({
        smsEnabled: np.smsEnabled ?? true,
        emailEnabled: np.emailEnabled ?? true,
        voiceEnabled: np.voiceEnabled ?? false,
        pushEnabled: np.pushEnabled ?? false,
        quietHoursStart: np.quietHoursStart ? np.quietHoursStart.toString() : undefined,
        quietHoursEnd: np.quietHoursEnd ? np.quietHoursEnd.toString() : undefined,
        optOutTimestamp: np.optOutTimestamp || undefined
      });
    }

    // Map health score
    let healthScore: HealthScore | undefined;
    if (row.healthScore && row.healthScore.length > 0) {
      const hs = row.healthScore[0];
      healthScore = new HealthScore(
        Number(hs.score),
        hs.factors as any,
        hs.calculatedAt || undefined
      );
    }

    return new Customer({
      id: row.id,
      tenantId,
      name: row.name,
      userId: row.userId,
      email,
      phone,
      properties,
      preferences,
      healthScore,
      createdAt: row.createdAt || undefined
    });
  }
}
