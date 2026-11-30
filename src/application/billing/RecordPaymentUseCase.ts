import { IInvoiceRepository } from '../../domain/billing/repositories/IInvoiceRepository';
import { IPaymentRepository } from '../../domain/billing/repositories/IPaymentRepository';
import { Payment } from '../../domain/billing/entities/Payment';
import { Money } from '../../domain/billing/valueObjects/Money';
import { PaymentMethod } from '../../domain/billing/valueObjects/PaymentMethod';
import crypto from 'node:crypto';

export interface RecordPaymentCommand {
  tenantId: string;
  customerId: string;
  amount: number;
  method: string;
  invoiceId?: string;
}

export class RecordPaymentUseCase {
  constructor(
    private readonly invoiceRepo: IInvoiceRepository,
    private readonly paymentRepo: IPaymentRepository
  ) {}

  public async execute(command: RecordPaymentCommand) {
    const paymentMoney = Money.fromDollars(command.amount);
    const paymentId = crypto.randomUUID();
    const externalTxnId = `mock-txn-${Date.now()}`;

    let invoiceDto = null;

    if (command.invoiceId) {
      const invoice = await this.invoiceRepo.findById(command.invoiceId, command.tenantId);
      if (!invoice) {
        throw new Error(`Invoice ${command.invoiceId} not found`);
      }

      // Enforce domain invariant: apply payment & validate bounds
      invoice.applyPayment(paymentMoney);
      await this.invoiceRepo.save(invoice);

      invoiceDto = {
        id: invoice.id,
        status: invoice.status,
        remainingBalance: invoice.remainingBalance.toDollars()
      };
    }

    const payment = new Payment(
      paymentId,
      command.tenantId,
      command.customerId,
      paymentMoney,
      (command.method as PaymentMethod) || PaymentMethod.CREDIT_CARD,
      'completed',
      command.invoiceId,
      externalTxnId
    );

    await this.paymentRepo.save(payment);

    return {
      id: payment.id,
      invoiceId: payment.invoiceId,
      customerId: payment.customerId,
      amount: payment.amount.toDollars(),
      method: payment.method,
      status: payment.status,
      externalTransactionId: payment.externalTransactionId,
      invoice: invoiceDto
    };
  }
}
