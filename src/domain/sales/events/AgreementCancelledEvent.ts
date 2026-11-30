export class AgreementCancelledEvent {
  public readonly occurredAt: Date;

  constructor(
    public readonly agreementId: string,
    public readonly tenantId: string,
    public readonly reason?: string,
    occurredAt?: Date
  ) {
    this.occurredAt = occurredAt ?? new Date();
  }
}
