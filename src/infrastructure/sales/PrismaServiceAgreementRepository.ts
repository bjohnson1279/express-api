import { PrismaClient } from '../../shared/database';
import { ServiceAgreement, AgreementStatus } from '../../domain/sales/entities/ServiceAgreement';
import { AgreementSignature } from '../../domain/sales/valueObjects/AgreementSignature';
import { IServiceAgreementRepository } from '../../domain/sales/repositories/IServiceAgreementRepository';
import { Money } from '../../domain/billing/valueObjects/Money';

export class PrismaServiceAgreementRepository implements IServiceAgreementRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async findById(id: string, tenantId?: string): Promise<ServiceAgreement | null> {
    const where: any = { id };
    if (tenantId) {
      where.tenantId = tenantId;
    }

    const row = await this.prisma.serviceAgreement.findFirst({ where });
    if (!row) return null;

    return this.mapToDomain(row);
  }

  public async findAll(tenantId?: string, customerId?: string): Promise<ServiceAgreement[]> {
    const where: any = {};
    if (tenantId) where.tenantId = tenantId;
    if (customerId) where.customerId = customerId;

    const rows = await this.prisma.serviceAgreement.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(r => this.mapToDomain(r));
  }

  public async save(agreement: ServiceAgreement): Promise<void> {
    const signature = agreement.signature;
    await this.prisma.serviceAgreement.upsert({
      where: { id: agreement.id },
      create: {
        id: agreement.id,
        tenantId: agreement.tenantId,
        customerId: agreement.customerId,
        propertyId: agreement.propertyId,
        cadence: agreement.cadence as any,
        recurringAmount: agreement.recurringAmount.toDollars(),
        startDate: agreement.startDate,
        status: agreement.status as any,
        signatureSvg: signature?.signatureSvg ?? null,
        signedAt: signature?.signedAt ?? null,
        pdfUrl: agreement.pdfUrl,
        contractId: agreement.contractId
      },
      update: {
        status: agreement.status as any,
        signatureSvg: signature?.signatureSvg ?? null,
        signedAt: signature?.signedAt ?? null,
        pdfUrl: agreement.pdfUrl,
        contractId: agreement.contractId
      }
    });
  }

  private mapToDomain(row: any): ServiceAgreement {
    const signature = row.signatureSvg
      ? new AgreementSignature(row.signatureSvg, undefined, row.signedAt || undefined)
      : null;

    return new ServiceAgreement({
      id: row.id,
      tenantId: row.tenantId,
      customerId: row.customerId,
      propertyId: row.propertyId,
      cadence: row.cadence,
      recurringAmount: Money.fromDollars(Number(row.recurringAmount)),
      startDate: row.startDate,
      status: (row.status || 'draft').toLowerCase() as AgreementStatus,
      signature,
      pdfUrl: row.pdfUrl,
      contractId: row.contractId,
      createdAt: row.createdAt || undefined
    });
  }
}
