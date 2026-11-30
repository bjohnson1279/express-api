import { ICustomerRepository } from '../../domain/crm/repositories/ICustomerRepository';
import { CustomerHealthScoreCalculator } from '../../domain/crm/services/CustomerHealthScoreCalculator';

export interface HealthScoreInputDTO {
  customerId: string;
  tenantId: string;
  unpaidInvoicesCount: number;
  hasActiveContract: boolean;
  hasRecentContact: boolean;
  monthsSinceLastJob?: number;
}

export class CalculateCustomerHealthScoreUseCase {
  constructor(private readonly customerRepo: ICustomerRepository) {}

  public async execute(input: HealthScoreInputDTO) {
    const customer = await this.customerRepo.findById(input.customerId, input.tenantId);
    if (!customer) {
      throw new Error(`Customer with ID ${input.customerId} not found.`);
    }

    const healthScore = CustomerHealthScoreCalculator.calculate({
      unpaidInvoicesCount: input.unpaidInvoicesCount,
      hasActiveContract: input.hasActiveContract,
      hasRecentContact: input.hasRecentContact,
      monthsSinceLastJob: input.monthsSinceLastJob ?? null
    });

    customer.assignHealthScore(healthScore);
    await this.customerRepo.save(customer);

    return {
      customerId: customer.id,
      score: healthScore.score,
      riskLevel: healthScore.riskLevel,
      factors: healthScore.factors,
      calculatedAt: healthScore.calculatedAt.toISOString()
    };
  }
}
