import { Money } from '../../billing/valueObjects/Money';
import { AgreementSignature } from '../valueObjects/AgreementSignature';
import { AgreementSignedEvent } from '../events/AgreementSignedEvent';
import { AgreementCancelledEvent } from '../events/AgreementCancelledEvent';

export type AgreementStatus = 'draft' | 'sent' | 'signed' | 'cancelled';

export class ServiceAgreement {
  public readonly id: string;
  public readonly tenantId: string;
  public readonly customerId: string;
  public readonly propertyId: string;
  public readonly cadence: string;
  public readonly recurringAmount: Money;
  public readonly startDate: Date;
  public readonly createdAt: Date;

  private _status: AgreementStatus;
  private _signature: AgreementSignature | null = null;
  private _pdfUrl: string | null = null;
  private _contractId: string | null = null;
  private _domainEvents: any[] = [];

  constructor(params: {
    id: string;
    tenantId: string;
    customerId: string;
    propertyId: string;
    cadence: string;
    recurringAmount: Money;
    startDate: Date;
    status?: AgreementStatus;
    signature?: AgreementSignature | null;
    pdfUrl?: string | null;
    contractId?: string | null;
    createdAt?: Date;
  }) {
    if (!params.id) throw new Error('Agreement ID cannot be empty.');
    if (!params.tenantId) throw new Error('Tenant ID cannot be empty.');
    if (!params.customerId) throw new Error('Customer ID cannot be empty.');
    if (!params.propertyId) throw new Error('Property ID cannot be empty.');
    if (!params.cadence) throw new Error('Cadence cannot be empty.');

    this.id = params.id;
    this.tenantId = params.tenantId;
    this.customerId = params.customerId;
    this.propertyId = params.propertyId;
    this.cadence = params.cadence;
    this.recurringAmount = params.recurringAmount;
    this.startDate = new Date(params.startDate);
    this._status = params.status ?? 'draft';
    this._signature = params.signature ?? null;
    this._pdfUrl = params.pdfUrl ?? null;
    this._contractId = params.contractId ?? null;
    this.createdAt = params.createdAt ? new Date(params.createdAt) : new Date();
  }

  public get status(): AgreementStatus {
    return this._status;
  }

  public get signature(): AgreementSignature | null {
    return this._signature;
  }

  public get pdfUrl(): string | null {
    return this._pdfUrl;
  }

  public get contractId(): string | null {
    return this._contractId;
  }

  public get domainEvents(): any[] {
    return [...this._domainEvents];
  }

  public clearDomainEvents(): void {
    this._domainEvents = [];
  }

  public setPdfUrl(url: string): void {
    if (!url || !url.trim()) throw new Error('PDF URL cannot be empty.');
    this._pdfUrl = url.trim();
  }

  public send(): void {
    if (this._status !== 'draft') {
      throw new Error(`Cannot mark agreement as sent when status is '${this._status}'.`);
    }
    this._status = 'sent';
  }

  public sign(signatureSvg: string, signerName?: string): AgreementSignedEvent {
    if (this._status === 'signed') {
      throw new Error(`Agreement '${this.id}' is already signed.`);
    }
    if (this._status === 'cancelled') {
      throw new Error(`Cannot sign cancelled agreement '${this.id}'.`);
    }

    this._signature = new AgreementSignature(signatureSvg, signerName);
    this._status = 'signed';

    const event = new AgreementSignedEvent(
      this.id,
      this.tenantId,
      this.customerId,
      this.propertyId,
      this.recurringAmount,
      this.cadence,
      this.startDate,
      this._signature.signedAt
    );
    this._domainEvents.push(event);
    return event;
  }

  public linkContract(contractId: string): void {
    if (!contractId) throw new Error('Contract ID cannot be empty.');
    this._contractId = contractId;
  }

  public cancel(reason?: string): AgreementCancelledEvent {
    if (this._status === 'cancelled') {
      throw new Error(`Agreement '${this.id}' is already cancelled.`);
    }

    this._status = 'cancelled';
    const event = new AgreementCancelledEvent(this.id, this.tenantId, reason);
    this._domainEvents.push(event);
    return event;
  }
}
