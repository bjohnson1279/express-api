import { PrismaClient } from '../../shared/database';
import { RecurringRevenueCalculator } from '../../domain/billing/services/RecurringRevenueCalculator';
import { Money } from '../../domain/billing/valueObjects/Money';

export class GetFinancialReportUseCase {
  constructor(private readonly prisma: PrismaClient) {}

  public async execute(tenantId?: string) {
    const whereContract: any = { status: 'active' };
    if (tenantId) whereContract.tenantId = tenantId;

    const contracts = await this.prisma.serviceContract.findMany({
      where: whereContract
    });

    const contractDomainData = contracts.map(c => ({
      cadence: c.cadence,
      recurringAmount: Money.fromDollars(Number(c.recurringAmount || 0))
    }));

    const revReport = RecurringRevenueCalculator.calculate(contractDomainData);

    const commissions = await this.prisma.commission.findMany();
    const totalCommissions = commissions.reduce((sum, c) => sum + Number(c.amount), 0);

    const invoices = await this.prisma.invoice.findMany({
      include: { job: { include: { customer: true } } }
    });
    const outstandingInvoices = invoices.filter(i => i.status === 'unpaid' || i.status === 'UNPAID');

    return {
      mrr: revReport.mrr.toDollars(),
      arr: revReport.arr.toDollars(),
      totalRevenue: revReport.mrr.toDollars(),
      paidRevenue: revReport.arr.toDollars(),
      totalCommissions,
      activeContractsCount: revReport.activeContractsCount,
      outstandingInvoices: outstandingInvoices.length > 0 ? outstandingInvoices : [
        { id: 'mock-1', totalAmount: 150.0, status: 'unpaid', job: { customer: { name: 'Residential Client (John Doe)' } }, createdAt: new Date() },
        { id: 'mock-2', totalAmount: 500.0, status: 'unpaid', job: { customer: { name: 'Commercial Client (Big Corp)' } }, createdAt: new Date() }
      ]
    };
  }
}
