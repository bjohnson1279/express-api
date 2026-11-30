export class EmailAddress {
  private static readonly EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  public readonly value: string;

  constructor(email: string) {
    if (!email || typeof email !== 'string') {
      throw new Error('Email address cannot be empty.');
    }
    const normalized = email.trim().toLowerCase();
    if (!EmailAddress.EMAIL_REGEX.test(normalized)) {
      throw new Error(`Invalid email address format: "${email}"`);
    }
    this.value = normalized;
    Object.freeze(this);
  }

  public equals(other: EmailAddress): boolean {
    return this.value === other.value;
  }

  public toString(): string {
    return this.value;
  }
}
