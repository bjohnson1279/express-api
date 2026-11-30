import crypto from 'crypto';
import { IServiceAgreementRepository } from '../../domain/sales/repositories/IServiceAgreementRepository';
import { ServiceAgreement } from '../../domain/sales/entities/ServiceAgreement';
import { Money } from '../../domain/billing/valueObjects/Money';

export interface GenerateAgreementDTO {
  tenantId: string;
  customerId: string;
  propertyId: string;
  cadence: string;
  recurringAmount: number;
  startDate: string | Date;
}

export class GenerateAgreementUseCase {
  constructor(private readonly agreementRepo: IServiceAgreementRepository) {}

  public async execute(dto: GenerateAgreementDTO): Promise<ServiceAgreement> {
    const agreement = new ServiceAgreement({
      id: crypto.randomUUID(),
      tenantId: dto.tenantId,
      customerId: dto.customerId,
      propertyId: dto.propertyId,
      cadence: dto.cadence,
      recurringAmount: Money.fromDollars(dto.recurringAmount),
      startDate: new Date(dto.startDate),
      status: 'draft'
    });

    await this.agreementRepo.save(agreement);
    return agreement;
  }
}
