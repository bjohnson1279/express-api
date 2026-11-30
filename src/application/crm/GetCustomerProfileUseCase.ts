import { ICustomerRepository } from '../../domain/crm/repositories/ICustomerRepository';

export interface CustomerProfileDTO {
  id: string;
  tenantId: string;
  name: string;
  email: string | null;
  phone: string | null;
  properties: Array<{
    id: string;
    address: string;
    city: string;
    state: string;
    zipCode: string;
    fullAddress: string;
  }>;
  preferences: {
    smsEnabled: boolean;
    emailEnabled: boolean;
    voiceEnabled: boolean;
    pushEnabled: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
    optOutTimestamp?: string;
  };
  healthScore?: {
    score: number;
    riskLevel: string;
    factors: Record<string, any>;
    calculatedAt: string;
  };
  createdAt: string;
}

export class GetCustomerProfileUseCase {
  constructor(private readonly customerRepo: ICustomerRepository) {}

  public async execute(customerId: string, tenantId?: string): Promise<CustomerProfileDTO | null> {
    const customer = await this.customerRepo.findById(customerId, tenantId);
    if (!customer) return null;

    const prefs = customer.preferences;
    return {
      id: customer.id,
      tenantId: customer.tenantId,
      name: customer.name,
      email: customer.email ? customer.email.value : null,
      phone: customer.phone ? customer.phone.value : null,
      properties: customer.properties.map(p => ({
        id: p.id,
        address: p.address.street,
        city: p.address.city,
        state: p.address.state,
        zipCode: p.address.zipCode,
        fullAddress: p.address.fullAddress
      })),
      preferences: {
        smsEnabled: prefs.smsEnabled,
        emailEnabled: prefs.emailEnabled,
        voiceEnabled: prefs.voiceEnabled,
        pushEnabled: prefs.pushEnabled,
        quietHoursStart: prefs.quietHoursStart,
        quietHoursEnd: prefs.quietHoursEnd,
        optOutTimestamp: prefs.optOutTimestamp ? prefs.optOutTimestamp.toISOString() : undefined
      },
      healthScore: customer.healthScore
        ? {
            score: customer.healthScore.score,
            riskLevel: customer.healthScore.riskLevel,
            factors: customer.healthScore.factors,
            calculatedAt: customer.healthScore.calculatedAt.toISOString()
          }
        : undefined,
      createdAt: customer.createdAt.toISOString()
    };
  }
}
