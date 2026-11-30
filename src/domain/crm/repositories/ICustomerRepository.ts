import { Customer } from '../entities/Customer';

export interface ICustomerRepository {
  findById(id: string, tenantId?: string): Promise<Customer | null>;
  findAll(tenantId?: string): Promise<Customer[]>;
  save(customer: Customer): Promise<void>;
}
