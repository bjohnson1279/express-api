export class PhoneNumber {
  public readonly value: string;

  constructor(phone: string) {
    if (!phone || typeof phone !== 'string') {
      throw new Error('Phone number cannot be empty.');
    }
    // Strip non-digits except leading +
    const cleaned = phone.trim().replace(/(?!^\+)[^\d]/g, '');
    if (cleaned.replace(/\D/g, '').length < 10) {
      throw new Error(`Invalid phone number: must contain at least 10 digits. Received: "${phone}"`);
    }
    this.value = cleaned;
    Object.freeze(this);
  }

  public equals(other: PhoneNumber): boolean {
    return this.value === other.value;
  }

  public toString(): string {
    return this.value;
  }
}
