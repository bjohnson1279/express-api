import { CommunicationPreferences } from '../valueObjects/CommunicationPreferences';

export class CustomerPreferencesUpdatedEvent {
  public readonly occurredOn: Date;

  constructor(
    public readonly customerId: string,
    public readonly tenantId: string,
    public readonly preferences: CommunicationPreferences
  ) {
    this.occurredOn = new Date();
    Object.freeze(this);
  }
}
