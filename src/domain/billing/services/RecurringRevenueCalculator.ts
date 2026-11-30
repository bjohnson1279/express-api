import { Money } from '../valueObjects/Money';
import { monthlyMultiplierForCadence, BillingCadence } from '../valueObjects/BillingCadence';

export interface ActiveContractData {
  cadence: BillingCadence | string;
  recurringAmount: Money;
}

export interface RevenueReportResult {
  mrr: Money;
  arr: Money;
  activeContractsCount: number;
}

export class RecurringRevenueCalculator {
  public static calculate(contracts: ActiveContractData[], currency = 'USD'): RevenueReportResult {
    let totalMrrCents = 0;

    for (const contract of contracts) {
      const multiplier = monthlyMultiplierForCadence(contract.cadence);
      // Precise integer cents calculation
      totalMrrCents += Math.round(contract.recurringAmount.amountInCents * multiplier);
    }

    const mrr = Money.fromCents(totalMrrCents, currency);
    const arr = mrr.multiply(12);

    return {
      mrr,
      arr,
      activeContractsCount: contracts.length
    };
  }
}
