import { Money } from '../valueObjects/Money';
import { CustomerId, InvoiceId, PaymentId, TenantId } from '../valueObjects/Identifiers';
import { PaymentMethod } from '../valueObjects/PaymentMethod';

export type PaymentStatus = 'pending' | 'completed' | 'failed';

export class Payment {
  constructor(
    public readonly id: PaymentId,
    public readonly tenantId: TenantId,
    public readonly customerId: CustomerId,
    public readonly amount: Money,
    public readonly method: PaymentMethod,
    public readonly status: PaymentStatus = 'completed',
    public readonly invoiceId?: InvoiceId,
    public readonly externalTransactionId?: string,
    public readonly createdAt: Date = new Date()
  ) {
    if (amount.amountInCents <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }
  }
}
