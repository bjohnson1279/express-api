import { Money } from '../valueObjects/Money';
import { CustomerId, InvoiceId, JobId, TenantId } from '../valueObjects/Identifiers';

export class InvoicePaidEvent {
  public readonly occurredOn: Date;

  constructor(
    public readonly invoiceId: InvoiceId,
    public readonly tenantId: TenantId,
    public readonly customerId: CustomerId,
    public readonly jobId: JobId,
    public readonly totalAmount: Money
  ) {
    this.occurredOn = new Date();
    Object.freeze(this);
  }
}
