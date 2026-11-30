import { Money } from '../../billing/valueObjects/Money';

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';

export class SalesCampaign {
  public readonly id: string;
  public readonly tenantId: string;
  public readonly createdAt: Date;

  private _name: string;
  private _budget: Money | null;
  private _startDate: Date | null;
  private _endDate: Date | null;
  private _status: CampaignStatus;

  constructor(params: {
    id: string;
    tenantId: string;
    name: string;
    budget?: Money | null;
    startDate?: Date | null;
    endDate?: Date | null;
    status?: CampaignStatus;
    createdAt?: Date;
  }) {
    if (!params.id) throw new Error('Campaign ID cannot be empty.');
    if (!params.tenantId) throw new Error('Tenant ID cannot be empty.');
    if (!params.name || !params.name.trim()) throw new Error('Campaign name cannot be empty.');

    const start = params.startDate ? new Date(params.startDate) : null;
    const end = params.endDate ? new Date(params.endDate) : null;
    if (start && end && end.getTime() < start.getTime()) {
      throw new Error(`Campaign end date (${end.toISOString()}) cannot precede start date (${start.toISOString()}).`);
    }

    this.id = params.id;
    this.tenantId = params.tenantId;
    this._name = params.name.trim();
    this._budget = params.budget ?? null;
    this._startDate = start;
    this._endDate = end;
    this._status = params.status ?? 'draft';
    this.createdAt = params.createdAt ? new Date(params.createdAt) : new Date();
  }

  public get name(): string {
    return this._name;
  }

  public get budget(): Money | null {
    return this._budget;
  }

  public get startDate(): Date | null {
    return this._startDate;
  }

  public get endDate(): Date | null {
    return this._endDate;
  }

  public get status(): CampaignStatus {
    return this._status;
  }

  public activate(): void {
    this._status = 'active';
  }

  public pause(): void {
    this._status = 'paused';
  }

  public complete(): void {
    this._status = 'completed';
  }

  public updateBudget(budget: Money | null): void {
    this._budget = budget;
  }
}
