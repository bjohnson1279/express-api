import { EmailAddress } from '../valueObjects/EmailAddress';
import { PhoneNumber } from '../valueObjects/PhoneNumber';
import { CommunicationPreferences } from '../valueObjects/CommunicationPreferences';
import { HealthScore } from '../valueObjects/HealthScore';
import { Property } from './Property';
import { CustomerPreferencesUpdatedEvent } from '../events/CustomerPreferencesUpdatedEvent';

export class Customer {
  private _name: string;
  private _email?: EmailAddress;
  private _phone?: PhoneNumber;
  private _properties: Property[] = [];
  private _preferences: CommunicationPreferences;
  private _healthScore?: HealthScore;
  private _domainEvents: any[] = [];

  constructor(params: {
    id: string;
    tenantId: string;
    userId?: string;
    name: string;
    email?: EmailAddress;
    phone?: PhoneNumber;
    properties?: Property[];
    preferences?: CommunicationPreferences;
    healthScore?: HealthScore;
    createdAt?: Date;
  }) {
    if (!params.name || params.name.trim().length === 0) {
      throw new Error('Customer name cannot be empty.');
    }
    this.id = params.id;
    this.tenantId = params.tenantId;
    this.userId = params.userId;
    this._name = params.name.trim();
    this._email = params.email;
    this._phone = params.phone;
    this._properties = params.properties ? [...params.properties] : [];
    this._preferences = params.preferences || new CommunicationPreferences({});
    this._healthScore = params.healthScore;
    this.createdAt = params.createdAt || new Date();
  }

  public readonly id: string;
  public readonly tenantId: string;
  public readonly userId?: string;
  public readonly createdAt: Date;

  public get name(): string {
    return this._name;
  }

  public get email(): EmailAddress | undefined {
    return this._email;
  }

  public get phone(): PhoneNumber | undefined {
    return this._phone;
  }

  public get properties(): ReadonlyArray<Property> {
    return [...this._properties];
  }

  public get preferences(): CommunicationPreferences {
    return this._preferences;
  }

  public get healthScore(): HealthScore | undefined {
    return this._healthScore;
  }

  public get domainEvents(): ReadonlyArray<any> {
    return [...this._domainEvents];
  }

  public clearDomainEvents(): void {
    this._domainEvents = [];
  }

  public updateName(name: string): void {
    if (!name || name.trim().length === 0) {
      throw new Error('Customer name cannot be empty.');
    }
    this._name = name.trim();
  }

  public updatePreferences(newPreferences: CommunicationPreferences): CustomerPreferencesUpdatedEvent {
    this._preferences = newPreferences;
    const event = new CustomerPreferencesUpdatedEvent(this.id, this.tenantId, newPreferences);
    this._domainEvents.push(event);
    return event;
  }

  public addProperty(property: Property): void {
    if (this._properties.some(p => p.id === property.id)) {
      throw new Error(`Property ${property.id} is already linked to Customer ${this.id}.`);
    }
    this._properties.push(property);
  }

  public assignHealthScore(score: HealthScore): void {
    this._healthScore = score;
  }
}
