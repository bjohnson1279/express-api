import { PrismaClient } from '../../shared/database';
import { Quote } from '../../domain/billing/entities/Quote';
import { IQuoteRepository } from '../../domain/billing/repositories/IQuoteRepository';
import { Money } from '../../domain/billing/valueObjects/Money';
import { CustomerId, QuoteId, TenantId } from '../../domain/billing/valueObjects/Identifiers';

export class PrismaQuoteRepository implements IQuoteRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async findById(id: QuoteId, tenantId?: TenantId): Promise<Quote | null> {
    const where: any = { id };
    if (tenantId) {
      where.customer = { user: { tenantId } };
    }

    const row = await this.prisma.quote.findFirst({
      where,
      include: { customer: { include: { user: true } } }
    });

    if (!row) return null;

    const rowTenantId = row.customer?.user?.tenantId || tenantId || '';
    return new Quote(
      row.id,
      rowTenantId,
      row.customerId,
      row.propertyId,
      Money.fromDollars(Number(row.totalAmount)),
      row.status as any,
      row.createdAt || undefined
    );
  }

  public async findAll(tenantId?: TenantId, customerId?: CustomerId): Promise<Quote[]> {
    const where: any = {};
    if (customerId) where.customerId = customerId;
    if (tenantId) where.customer = { user: { tenantId } };

    const rows = await this.prisma.quote.findMany({
      where,
      include: { customer: { include: { user: true } } },
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(row => {
      const rowTenantId = row.customer?.user?.tenantId || tenantId || '';
      return new Quote(
        row.id,
        rowTenantId,
        row.customerId,
        row.propertyId,
        Money.fromDollars(Number(row.totalAmount)),
        row.status as any,
        row.createdAt || undefined
      );
    });
  }

  public async save(quote: Quote): Promise<void> {
    await this.prisma.quote.upsert({
      where: { id: quote.id },
      create: {
        id: quote.id,
        customerId: quote.customerId,
        propertyId: quote.propertyId,
        totalAmount: quote.totalAmount.toDollars(),
        status: quote.status,
        createdAt: quote.createdAt
      },
      update: {
        status: quote.status,
        totalAmount: quote.totalAmount.toDollars()
      }
    });
  }
}
