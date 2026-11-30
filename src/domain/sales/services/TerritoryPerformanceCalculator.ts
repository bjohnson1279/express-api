import { Money } from '../../billing/valueObjects/Money';

export interface CanvassStatsInput {
  totalPins: number;
  pitched: number;
  sold: number;
  notHome: number;
  notInterested: number;
  dnkCount: number;
  quotaTarget?: Money;
  actualRevenue?: Money;
}

export interface TerritoryPerformanceMetrics {
  totalPins: number;
  pitched: number;
  sold: number;
  notHome: number;
  notInterested: number;
  dnkCount: number;
  conversionRate: number; // percentage integer 0-100
  penetrationRate: number; // percentage integer 0-100
  quotaAttainmentRate: number; // percentage integer
}

export class TerritoryPerformanceCalculator {
  public static calculate(input: CanvassStatsInput): TerritoryPerformanceMetrics {
    const totalPins = Math.max(0, input.totalPins);
    const pitched = Math.max(0, input.pitched);
    const sold = Math.max(0, input.sold);
    const notHome = Math.max(0, input.notHome);
    const notInterested = Math.max(0, input.notInterested);
    const dnkCount = Math.max(0, input.dnkCount);

    const conversionRate = pitched > 0 ? Math.round((sold / pitched) * 100) : 0;
    const penetrationRate = totalPins > 0 ? Math.round((sold / totalPins) * 100) : 0;

    let quotaAttainmentRate = 0;
    if (input.quotaTarget && input.quotaTarget.amountInCents > 0 && input.actualRevenue) {
      quotaAttainmentRate = Math.round((input.actualRevenue.amountInCents / input.quotaTarget.amountInCents) * 100);
    }

    return {
      totalPins,
      pitched,
      sold,
      notHome,
      notInterested,
      dnkCount,
      conversionRate,
      penetrationRate,
      quotaAttainmentRate
    };
  }
}
