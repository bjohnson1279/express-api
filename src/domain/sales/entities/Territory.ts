import { Money } from '../../billing/valueObjects/Money';
import { TerritoryPolygon } from '../valueObjects/TerritoryPolygon';

export class Territory {
  public readonly id: string;
  public readonly tenantId: string;
  public readonly createdAt: Date;

  private _name: string;
  private _description: string | null;
  private _assignedRepId: string | null;
  private _color: string;
  private _polygon: TerritoryPolygon;
  private _quotaTarget: Money;
  private _isActive: boolean;

  constructor(params: {
    id: string;
    tenantId: string;
    name: string;
    polygon: TerritoryPolygon;
    description?: string | null;
    assignedRepId?: string | null;
    color?: string | null;
    quotaTarget?: Money;
    isActive?: boolean;
    createdAt?: Date;
  }) {
    if (!params.id) throw new Error('Territory ID cannot be empty.');
    if (!params.tenantId) throw new Error('Tenant ID cannot be empty.');
    if (!params.name || !params.name.trim()) throw new Error('Territory name cannot be empty.');

    this.id = params.id;
    this.tenantId = params.tenantId;
    this._name = params.name.trim();
    this._polygon = params.polygon;
    this._description = params.description?.trim() ?? null;
    this._assignedRepId = params.assignedRepId ?? null;
    this._color = params.color?.trim() || '#3b82f6';
    this._quotaTarget = params.quotaTarget ?? Money.zero();
    this._isActive = params.isActive ?? true;
    this.createdAt = params.createdAt ? new Date(params.createdAt) : new Date();
  }

  public get name(): string {
    return this._name;
  }

  public get description(): string | null {
    return this._description;
  }

  public get assignedRepId(): string | null {
    return this._assignedRepId;
  }

  public get color(): string {
    return this._color;
  }

  public get polygon(): TerritoryPolygon {
    return this._polygon;
  }

  public get quotaTarget(): Money {
    return this._quotaTarget;
  }

  public get isActive(): boolean {
    return this._isActive;
  }

  public updateName(name: string): void {
    if (!name || !name.trim()) throw new Error('Territory name cannot be empty.');
    this._name = name.trim();
  }

  public updateDescription(desc: string | null): void {
    this._description = desc?.trim() ?? null;
  }

  public updatePolygon(polygon: TerritoryPolygon): void {
    this._polygon = polygon;
  }

  public assignRep(repId: string | null): void {
    this._assignedRepId = repId;
  }

  public updateColor(color: string): void {
    if (!color || !color.trim()) throw new Error('Territory color cannot be empty.');
    this._color = color.trim();
  }

  public updateQuotaTarget(quota: Money): void {
    this._quotaTarget = quota;
  }

  public activate(): void {
    this._isActive = true;
  }

  public deactivate(): void {
    this._isActive = false;
  }
}
