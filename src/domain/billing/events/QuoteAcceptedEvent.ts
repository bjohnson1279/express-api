import { Money } from '../valueObjects/Money';
import { CustomerId, PropertyId, QuoteId, TenantId } from '../valueObjects/Identifiers';

export class QuoteAcceptedEvent {
  public readonly occurredOn: Date;

  constructor(
    public readonly quoteId: QuoteId,
    public readonly tenantId: TenantId,
    public readonly customerId: CustomerId,
    public readonly propertyId: PropertyId,
    public readonly totalAmount: Money
  ) {
    this.occurredOn = new Date();
    Object.freeze(this);
  }
}
