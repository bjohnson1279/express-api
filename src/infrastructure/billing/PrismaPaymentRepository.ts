import { PrismaClient } from '../../shared/database';
import { Payment } from '../../domain/billing/entities/Payment';
import { IPaymentRepository } from '../../domain/billing/repositories/IPaymentRepository';
import { Money } from '../../domain/billing/valueObjects/Money';
import { CustomerId, TenantId } from '../../domain/billing/valueObjects/Identifiers';

export class PrismaPaymentRepository implements IPaymentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async save(payment: Payment): Promise<void> {
    await this.prisma.payment.create({
      data: {
        id: payment.id,
        invoiceId: payment.invoiceId || null,
        customerId: payment.customerId,
        amount: payment.amount.toDollars(),
        method: payment.method as any,
        status: payment.status as any,
        externalTransactionId: payment.externalTransactionId || null,
        createdAt: payment.createdAt
      }
    });
  }

  public async findAll(tenantId?: TenantId, customerId?: CustomerId): Promise<Payment[]> {
    const where: any = {};
    if (customerId) where.customerId = customerId;

    const rows = await this.prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(r => new Payment(
      r.id,
      tenantId || '',
      r.customerId,
      Money.fromDollars(Number(r.amount)),
      r.method as any,
      r.status as any,
      r.invoiceId || undefined,
      r.externalTransactionId || undefined,
      r.createdAt || undefined
    ));
  }
}
