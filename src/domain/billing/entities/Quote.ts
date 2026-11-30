import { Money } from '../valueObjects/Money';
import { CustomerId, PropertyId, QuoteId, TenantId } from '../valueObjects/Identifiers';
import { QuoteAcceptedEvent } from '../events/QuoteAcceptedEvent';

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected';

export class Quote {
  private _status: QuoteStatus;
  private _acceptedAt?: Date;
  private _domainEvents: any[] = [];

  constructor(
    public readonly id: QuoteId,
    public readonly tenantId: TenantId,
    public readonly customerId: CustomerId,
    public readonly propertyId: PropertyId,
    public readonly totalAmount: Money,
    status: QuoteStatus = 'draft',
    public readonly createdAt: Date = new Date(),
    acceptedAt?: Date
  ) {
    if (totalAmount.amountInCents < 0) {
      throw new Error('Quote total amount cannot be negative.');
    }
    this._status = status;
    this._acceptedAt = acceptedAt;
  }

  public get status(): QuoteStatus {
    return this._status;
  }

  public get acceptedAt(): Date | undefined {
    return this._acceptedAt;
  }

  public get domainEvents(): ReadonlyArray<any> {
    return [...this._domainEvents];
  }

  public clearDomainEvents(): void {
    this._domainEvents = [];
  }

  public accept(): QuoteAcceptedEvent {
    if (this._status === 'accepted') {
      throw new Error(`Quote ${this.id} is already accepted.`);
    }
    if (this._status === 'rejected') {
      throw new Error(`Cannot accept rejected quote ${this.id}.`);
    }

    this._status = 'accepted';
    this._acceptedAt = new Date();

    const event = new QuoteAcceptedEvent(
      this.id,
      this.tenantId,
      this.customerId,
      this.propertyId,
      this.totalAmount
    );
    this._domainEvents.push(event);
    return event;
  }

  public reject(): void {
    if (this._status === 'accepted') {
      throw new Error(`Cannot reject already accepted quote ${this.id}.`);
    }
    this._status = 'rejected';
  }
}
