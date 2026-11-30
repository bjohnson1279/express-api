export class Money {
  private constructor(
    public readonly amountInCents: number,
    public readonly currency: string = 'USD'
  ) {
    if (!Number.isInteger(amountInCents)) {
      throw new Error(`Money amount must be an integer in minor units (cents). Received: ${amountInCents}`);
    }
    if (!currency || currency.length !== 3) {
      throw new Error(`Invalid ISO-4217 currency code: ${currency}`);
    }
    Object.freeze(this);
  }

  public static fromCents(cents: number, currency = 'USD'): Money {
    if (!Number.isInteger(cents)) {
      throw new Error(`Money amount must be an integer in minor units (cents). Received: ${cents}`);
    }
    return new Money(cents, currency.toUpperCase());
  }

  public static fromDollars(dollars: number, currency = 'USD'): Money {
    return new Money(Math.round(dollars * 100), currency.toUpperCase());
  }

  public static zero(currency = 'USD'): Money {
    return new Money(0, currency.toUpperCase());
  }

  public add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountInCents + other.amountInCents, this.currency);
  }

  public subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountInCents - other.amountInCents, this.currency);
  }

  public multiply(factor: number): Money {
    return new Money(Math.round(this.amountInCents * factor), this.currency);
  }

  public isGreaterThan(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.amountInCents > other.amountInCents;
  }

  public isLessThanOrEqual(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.amountInCents <= other.amountInCents;
  }

  public equals(other: Money): boolean {
    return this.amountInCents === other.amountInCents && this.currency === other.currency;
  }

  public toDollars(): number {
    return this.amountInCents / 100;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new Error(`Currency mismatch: cannot operate on ${this.currency} and ${other.currency}`);
    }
  }
}
