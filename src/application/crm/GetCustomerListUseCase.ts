import { ICustomerRepository } from '../../domain/crm/repositories/ICustomerRepository';

export interface CustomerSummaryDTO {
  id: string;
  name: string;
  email: string | null;
  propertyCount: number;
  properties: Array<{
    id: string;
    address: string;
    city: string;
    state: string;
    zipCode: string;
  }>;
  createdAt: string;
}

export class GetCustomerListUseCase {
  constructor(private readonly customerRepo: ICustomerRepository) {}

  public async execute(tenantId: string): Promise<CustomerSummaryDTO[]> {
    const customers = await this.customerRepo.findAll(tenantId);

    return customers.map(c => ({
      id: c.id,
      name: c.name,
      email: c.email ? c.email.value : null,
      propertyCount: c.properties.length,
      properties: c.properties.map(p => ({
        id: p.id,
        address: p.address.street,
        city: p.address.city,
        state: p.address.state,
        zipCode: p.address.zipCode
      })),
      createdAt: c.createdAt.toISOString()
    }));
  }
}
