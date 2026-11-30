import { Money } from '../valueObjects/Money';
import { CustomerId, InvoiceId, JobId, TenantId } from '../valueObjects/Identifiers';
import { InvoicePaidEvent } from '../events/InvoicePaidEvent';

export type InvoiceStatus = 'unpaid' | 'partially_paid' | 'paid' | 'void';

export class Invoice {
  private _status: InvoiceStatus;
  private _paidAmount: Money;
  private _domainEvents: any[] = [];

  constructor(
    public readonly id: InvoiceId,
    public readonly tenantId: TenantId,
    public readonly customerId: CustomerId,
    public readonly jobId: JobId,
    public readonly totalAmount: Money,
    paidAmount?: Money,
    status: InvoiceStatus = 'unpaid',
    public readonly createdAt: Date = new Date()
  ) {
    if (totalAmount.amountInCents <= 0) {
      throw new Error(`Invoice total amount must be positive. Received: ${totalAmount.amountInCents} cents`);
    }
    this._paidAmount = paidAmount || Money.zero(totalAmount.currency);
    this._status = status;
  }

  public get status(): InvoiceStatus {
    return this._status;
  }

  public get paidAmount(): Money {
    return this._paidAmount;
  }

  public get remainingBalance(): Money {
    return this.totalAmount.subtract(this._paidAmount);
  }

  public get domainEvents(): ReadonlyArray<any> {
    return [...this._domainEvents];
  }

  public clearDomainEvents(): void {
    this._domainEvents = [];
  }

  public applyPayment(paymentAmount: Money): InvoicePaidEvent | null {
    if (this._status === 'paid') {
      throw new Error(`Invoice ${this.id} is already fully paid.`);
    }
    if (this._status === 'void') {
      throw new Error(`Cannot apply payment to voided invoice ${this.id}.`);
    }
    if (paymentAmount.amountInCents <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }
    if (paymentAmount.isGreaterThan(this.remainingBalance)) {
      throw new Error(
        `Payment amount of $${paymentAmount.toDollars()} exceeds remaining balance of $${this.remainingBalance.toDollars()}.`
      );
    }

    this._paidAmount = this._paidAmount.add(paymentAmount);

    if (this._paidAmount.equals(this.totalAmount)) {
      this._status = 'paid';
      const event = new InvoicePaidEvent(
        this.id,
        this.tenantId,
        this.customerId,
        this.jobId,
        this.totalAmount
      );
      this._domainEvents.push(event);
      return event;
    } else {
      this._status = 'partially_paid';
      return null;
    }
  }

  public void(): void {
    if (this._paidAmount.amountInCents > 0) {
      throw new Error('Cannot void an invoice that has payments applied. Please refund payments first.');
    }
    this._status = 'void';
  }
}
