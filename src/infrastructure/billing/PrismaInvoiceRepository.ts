import { PrismaClient } from '../../shared/database';
import { Invoice } from '../../domain/billing/entities/Invoice';
import { IInvoiceRepository } from '../../domain/billing/repositories/IInvoiceRepository';
import { Money } from '../../domain/billing/valueObjects/Money';
import { CustomerId, InvoiceId, JobId, TenantId } from '../../domain/billing/valueObjects/Identifiers';

export class PrismaInvoiceRepository implements IInvoiceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async findById(id: InvoiceId, tenantId?: TenantId): Promise<Invoice | null> {
    const row = await this.prisma.invoice.findFirst({
      where: { id },
      include: {
        job: { include: { customer: { include: { user: true } } } },
        payments: true
      }
    });

    if (!row) return null;

    const rowTenantId = row.job?.tenantId || row.job?.customer?.user?.tenantId || tenantId || '';
    const customerId = row.job?.customerId || '';
    const paidCents = (row.payments || [])
      .filter((p: any) => p.status === 'completed')
      .reduce((sum: number, p: any) => sum + Math.round(Number(p.amount) * 100), 0);

    return new Invoice(
      row.id,
      rowTenantId,
      customerId,
      row.jobId,
      Money.fromDollars(Number(row.totalAmount)),
      Money.fromCents(paidCents),
      ((row.status || 'unpaid').toLowerCase()) as any,
      row.createdAt || undefined
    );
  }

  public async findByJobId(jobId: JobId, tenantId?: TenantId): Promise<Invoice | null> {
    const row = await this.prisma.invoice.findFirst({
      where: { jobId },
      include: { payments: true }
    });

    if (!row) return null;

    const paidCents = (row.payments || [])
      .filter((p: any) => p.status === 'completed')
      .reduce((sum: number, p: any) => sum + Math.round(Number(p.amount) * 100), 0);

    return new Invoice(
      row.id,
      tenantId || '',
      '',
      row.jobId,
      Money.fromDollars(Number(row.totalAmount)),
      Money.fromCents(paidCents),
      ((row.status || 'unpaid').toLowerCase()) as any,
      row.createdAt || undefined
    );
  }

  public async findOutstanding(tenantId?: TenantId): Promise<Invoice[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { status: { in: ['unpaid', 'UNPAID', 'partially_paid', 'PARTIALLY_PAID'] } },
      include: {
        job: { include: { customer: { include: { user: true } } } },
        payments: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(row => {
      const rowTenantId = row.job?.tenantId || row.job?.customer?.user?.tenantId || tenantId || '';
      const customerId = row.job?.customerId || '';
      const paidCents = (row.payments || [])
        .filter((p: any) => p.status === 'completed')
        .reduce((sum: number, p: any) => sum + Math.round(Number(p.amount) * 100), 0);

      return new Invoice(
        row.id,
        rowTenantId,
        customerId,
        row.jobId,
        Money.fromDollars(Number(row.totalAmount)),
        Money.fromCents(paidCents),
        ((row.status || 'unpaid').toLowerCase()) as any,
        row.createdAt || undefined
      );
    });
  }

  public async findAll(tenantId?: TenantId, customerId?: CustomerId): Promise<Invoice[]> {
    const where: any = {};
    if (customerId) where.job = { customerId };

    const rows = await this.prisma.invoice.findMany({
      where,
      include: {
        job: { include: { customer: true } },
        payments: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(row => {
      const paidCents = (row.payments || [])
        .filter((p: any) => p.status === 'completed')
        .reduce((sum: number, p: any) => sum + Math.round(Number(p.amount) * 100), 0);

      return new Invoice(
        row.id,
        tenantId || row.job?.tenantId || '',
        customerId || row.job?.customerId || '',
        row.jobId,
        Money.fromDollars(Number(row.totalAmount)),
        Money.fromCents(paidCents),
        ((row.status || 'unpaid').toLowerCase()) as any,
        row.createdAt || undefined
      );
    });
  }

  public async save(invoice: Invoice): Promise<void> {
    await this.prisma.invoice.upsert({
      where: { id: invoice.id },
      create: {
        id: invoice.id,
        jobId: invoice.jobId,
        totalAmount: invoice.totalAmount.toDollars(),
        status: invoice.status,
        createdAt: invoice.createdAt
      },
      update: {
        status: invoice.status,
        totalAmount: invoice.totalAmount.toDollars()
      }
    });
  }
}
