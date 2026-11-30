import { PrismaClient } from '../../shared/database';
import { IServiceAgreementRepository } from '../../domain/sales/repositories/IServiceAgreementRepository';
import { ServiceAgreement } from '../../domain/sales/entities/ServiceAgreement';

export interface SignAgreementDTO {
  agreementId: string;
  signatureSvg: string;
  signerName?: string;
}

export class SignAgreementUseCase {
  constructor(
    private readonly agreementRepo: IServiceAgreementRepository,
    private readonly prisma: PrismaClient
  ) {}

  public async execute(dto: SignAgreementDTO): Promise<{ agreement: ServiceAgreement; contractId: string }> {
    const agreement = await this.agreementRepo.findById(dto.agreementId);
    if (!agreement) {
      throw new Error(`Agreement with ID '${dto.agreementId}' not found.`);
    }

    // Domain invariant enforced inside ServiceAgreement aggregate root
    const event = agreement.sign(dto.signatureSvg, dto.signerName);

    // Side-effects: Auto-create active ServiceContract and draft Job
    const contract = await this.prisma.serviceContract.create({
      data: {
        tenantId: agreement.tenantId,
        customerId: agreement.customerId,
        propertyId: agreement.propertyId,
        cadence: agreement.cadence as any,
        startDate: agreement.startDate,
        recurringAmount: agreement.recurringAmount.toDollars(),
        status: 'active'
      }
    });

    await this.prisma.job.create({
      data: {
        tenantId: agreement.tenantId,
        customerId: agreement.customerId,
        propertyId: agreement.propertyId,
        contractId: contract.id,
        status: 'draft',
        scheduledStart: agreement.startDate
      }
    });

    agreement.linkContract(contract.id);
    await this.agreementRepo.save(agreement);

    return {
      agreement,
      contractId: contract.id
    };
  }
}
