export enum BillingCadence {
  ONE_TIME = 'ONE_TIME',
  MONTHLY = 'MONTHLY',
  BI_MONTHLY = 'BI_MONTHLY',
  QUARTERLY = 'QUARTERLY',
  SEMI_ANNUALLY = 'SEMI_ANNUALLY',
  ANNUALLY = 'ANNUALLY'
}

export function monthlyMultiplierForCadence(cadence: BillingCadence | string): number {
  switch (cadence) {
    case BillingCadence.MONTHLY:
    case 'MONTHLY':
      return 1;
    case BillingCadence.BI_MONTHLY:
    case 'BI_MONTHLY':
      return 0.5; // Every 2 months = 0.5 per month
    case BillingCadence.QUARTERLY:
    case 'QUARTERLY':
      return 1 / 3;
    case BillingCadence.SEMI_ANNUALLY:
    case 'SEMI_ANNUALLY':
      return 1 / 6;
    case BillingCadence.ANNUALLY:
    case 'ANNUALLY':
      return 1 / 12;
    case BillingCadence.ONE_TIME:
    case 'ONE_TIME':
    default:
      return 0;
  }
}
