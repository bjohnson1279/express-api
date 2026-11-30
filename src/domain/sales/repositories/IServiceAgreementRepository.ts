import { ServiceAgreement } from '../entities/ServiceAgreement';

export interface IServiceAgreementRepository {
  findById(id: string, tenantId?: string): Promise<ServiceAgreement | null>;
  findAll(tenantId?: string, customerId?: string): Promise<ServiceAgreement[]>;
  save(agreement: ServiceAgreement): Promise<void>;
}
