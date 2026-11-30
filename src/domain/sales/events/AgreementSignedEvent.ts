import { Money } from '../../billing/valueObjects/Money';

export class AgreementSignedEvent {
  public readonly occurredAt: Date;

  constructor(
    public readonly agreementId: string,
    public readonly tenantId: string,
    public readonly customerId: string,
    public readonly propertyId: string,
    public readonly recurringAmount: Money,
    public readonly cadence: string,
    public readonly startDate: Date,
    public readonly signedAt: Date,
    occurredAt?: Date
  ) {
    this.occurredAt = occurredAt ?? new Date();
  }
}
