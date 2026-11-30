import { Payment } from '../entities/Payment';
import { CustomerId, TenantId } from '../valueObjects/Identifiers';

export interface IPaymentRepository {
  save(payment: Payment): Promise<void>;
  findAll(tenantId?: TenantId, customerId?: CustomerId): Promise<Payment[]>;
}
