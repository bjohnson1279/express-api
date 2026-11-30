import { ICustomerRepository } from '../../domain/crm/repositories/ICustomerRepository';
import { CommunicationPreferences } from '../../domain/crm/valueObjects/CommunicationPreferences';

export interface UpdatePreferencesDTO {
  smsEnabled?: boolean;
  emailEnabled?: boolean;
  voiceEnabled?: boolean;
  pushEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
}

export class UpdateCustomerPreferencesUseCase {
  constructor(private readonly customerRepo: ICustomerRepository) {}

  public async execute(customerId: string, tenantId: string, dto: UpdatePreferencesDTO) {
    const customer = await this.customerRepo.findById(customerId, tenantId);
    if (!customer) {
      throw new Error(`Customer with ID ${customerId} not found.`);
    }

    const currentPrefs = customer.preferences;
    const newPrefs = new CommunicationPreferences({
      smsEnabled: dto.smsEnabled !== undefined ? dto.smsEnabled : currentPrefs.smsEnabled,
      emailEnabled: dto.emailEnabled !== undefined ? dto.emailEnabled : currentPrefs.emailEnabled,
      voiceEnabled: dto.voiceEnabled !== undefined ? dto.voiceEnabled : currentPrefs.voiceEnabled,
      pushEnabled: dto.pushEnabled !== undefined ? dto.pushEnabled : currentPrefs.pushEnabled,
      quietHoursStart: dto.quietHoursStart !== undefined ? dto.quietHoursStart : currentPrefs.quietHoursStart,
      quietHoursEnd: dto.quietHoursEnd !== undefined ? dto.quietHoursEnd : currentPrefs.quietHoursEnd,
      optOutTimestamp: currentPrefs.optOutTimestamp
    });

    // Domain invariant enforced inside Customer aggregate root
    const event = customer.updatePreferences(newPrefs);

    // Save aggregate root
    await this.customerRepo.save(customer);

    return {
      preferences: {
        smsEnabled: customer.preferences.smsEnabled,
        emailEnabled: customer.preferences.emailEnabled,
        voiceEnabled: customer.preferences.voiceEnabled,
        pushEnabled: customer.preferences.pushEnabled,
        quietHoursStart: customer.preferences.quietHoursStart,
        quietHoursEnd: customer.preferences.quietHoursEnd,
        optOutTimestamp: customer.preferences.optOutTimestamp ? customer.preferences.optOutTimestamp.toISOString() : null
      },
      event
    };
  }
}
