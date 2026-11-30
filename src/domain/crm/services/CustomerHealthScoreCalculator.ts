import { HealthScore } from '../valueObjects/HealthScore';

export interface CustomerHealthInput {
  unpaidInvoicesCount: number;
  hasActiveContract: boolean;
  hasRecentContact: boolean;
  monthsSinceLastJob: number | null;
}

export class CustomerHealthScoreCalculator {
  public static calculate(input: CustomerHealthInput): HealthScore {
    let score = 100;
    const factors: Record<string, any> = {};

    // 1. Unpaid invoices penalty (max 45 points)
    if (input.unpaidInvoicesCount > 0) {
      const deduction = Math.min(input.unpaidInvoicesCount * 15, 45);
      score -= deduction;
      factors.unpaidInvoices = { count: input.unpaidInvoicesCount, deduction };
    }

    // 2. Active contract retention
    if (!input.hasActiveContract) {
      score -= 20;
      factors.activeContract = { hasContract: false, deduction: 20 };
    } else {
      factors.activeContract = { hasContract: true, bonus: 0 };
    }

    // 3. Service visit recency
    if (input.monthsSinceLastJob !== null) {
      if (input.monthsSinceLastJob > 12) {
        score -= 30;
        factors.serviceInactivity = { months: Math.round(input.monthsSinceLastJob), deduction: 30 };
      } else if (input.monthsSinceLastJob > 6) {
        score -= 15;
        factors.serviceInactivity = { months: Math.round(input.monthsSinceLastJob), deduction: 15 };
      }
    } else {
      score -= 10;
      factors.serviceInactivity = { reason: 'no_completed_service_visits', deduction: 10 };
    }

    // 4. Communication engagement bonus
    if (input.hasRecentContact) {
      score = Math.min(100, score + 10);
      factors.recentContact = { withinDays: 30, bonus: 10 };
    }

    return new HealthScore(score, factors);
  }
}
