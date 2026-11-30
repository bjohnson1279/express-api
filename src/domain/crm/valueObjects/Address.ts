export class Address {
  public readonly street: string;
  public readonly city: string;
  public readonly state: string;
  public readonly zipCode: string;
  public readonly country: string;

  constructor(street: string, city: string = '', state: string = '', zipCode: string = '', country: string = 'US') {
    if (!street || typeof street !== 'string' || street.trim().length === 0) {
      throw new Error('Street address cannot be empty.');
    }
    this.street = street.trim();
    this.city = city.trim();
    this.state = state.trim();
    this.zipCode = zipCode.trim();
    this.country = country.trim().toUpperCase();
    Object.freeze(this);
  }

  public get fullAddress(): string {
    const parts = [this.street];
    if (this.city) parts.push(this.city);
    if (this.state && this.zipCode) {
      parts.push(`${this.state} ${this.zipCode}`);
    } else if (this.state) {
      parts.push(this.state);
    } else if (this.zipCode) {
      parts.push(this.zipCode);
    }
    return parts.join(', ');
  }

  public equals(other: Address): boolean {
    return (
      this.street.toLowerCase() === other.street.toLowerCase() &&
      this.city.toLowerCase() === other.city.toLowerCase() &&
      this.state.toLowerCase() === other.state.toLowerCase() &&
      this.zipCode === other.zipCode &&
      this.country === other.country
    );
  }

  public toString(): string {
    return this.fullAddress;
  }
}
