export class CommunicationPreferences {
  public readonly smsEnabled: boolean;
  public readonly emailEnabled: boolean;
  public readonly voiceEnabled: boolean;
  public readonly pushEnabled: boolean;
  public readonly quietHoursStart?: string;
  public readonly quietHoursEnd?: string;
  public readonly optOutTimestamp?: Date;

  constructor(params: {
    smsEnabled?: boolean;
    emailEnabled?: boolean;
    voiceEnabled?: boolean;
    pushEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
    optOutTimestamp?: Date | null;
  }) {
    this.smsEnabled = params.smsEnabled ?? true;
    this.emailEnabled = params.emailEnabled ?? true;
    this.voiceEnabled = params.voiceEnabled ?? false;
    this.pushEnabled = params.pushEnabled ?? false;
    this.quietHoursStart = params.quietHoursStart;
    this.quietHoursEnd = params.quietHoursEnd;

    // Domain Invariant: Opt-out timestamp synchronization
    if (!this.smsEnabled && !this.emailEnabled) {
      this.optOutTimestamp = params.optOutTimestamp || new Date();
    } else {
      this.optOutTimestamp = undefined;
    }

    Object.freeze(this);
  }

  public isFullyOptedOut(): boolean {
    return !this.smsEnabled && !this.emailEnabled;
  }

  public withUpdatedChannels(sms?: boolean, email?: boolean, voice?: boolean, push?: boolean): CommunicationPreferences {
    return new CommunicationPreferences({
      smsEnabled: sms !== undefined ? sms : this.smsEnabled,
      emailEnabled: email !== undefined ? email : this.emailEnabled,
      voiceEnabled: voice !== undefined ? voice : this.voiceEnabled,
      pushEnabled: push !== undefined ? push : this.pushEnabled,
      quietHoursStart: this.quietHoursStart,
      quietHoursEnd: this.quietHoursEnd,
      optOutTimestamp: this.optOutTimestamp
    });
  }
}
