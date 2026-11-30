import {
  Money,
  BillingCadence,
  monthlyMultiplierForCadence,
  Quote,
  Invoice,
  RecurringRevenueCalculator
} from '../../../../src/domain/billing';

describe('Financial Domain - Pure Unit Tests (0 DB Dependencies)', () => {
  describe('Money Value Object', () => {
    it('creates money from dollars and cents', () => {
      const m1 = Money.fromDollars(100.5);
      expect(m1.amountInCents).toBe(10050);
      expect(m1.toDollars()).toBe(100.5);
      expect(m1.currency).toBe('USD');

      const m2 = Money.fromCents(2500);
      expect(m2.amountInCents).toBe(2500);
      expect(m2.toDollars()).toBe(25);
    });

    it('performs exact addition and subtraction', () => {
      const a = Money.fromDollars(150.25);
      const b = Money.fromDollars(49.75);
      const sum = a.add(b);
      expect(sum.amountInCents).toBe(20000);
      expect(sum.toDollars()).toBe(200);

      const diff = a.subtract(b);
      expect(diff.amountInCents).toBe(10050);
      expect(diff.toDollars()).toBe(100.5);
    });

    it('multiplies and rounds cleanly', () => {
      const a = Money.fromDollars(33.33);
      const tripled = a.multiply(3);
      expect(tripled.amountInCents).toBe(9999);
      expect(tripled.toDollars()).toBe(99.99);
    });

    it('compares correctly and checks equality', () => {
      const a = Money.fromDollars(100);
      const b = Money.fromDollars(50);
      const c = Money.fromDollars(100);

      expect(a.isGreaterThan(b)).toBe(true);
      expect(b.isGreaterThan(a)).toBe(false);
      expect(b.isLessThanOrEqual(a)).toBe(true);
      expect(a.equals(c)).toBe(true);
      expect(a.equals(b)).toBe(false);
    });

    it('throws error when currencies do not match', () => {
      const usd = Money.fromDollars(100, 'USD');
      const eur = Money.fromDollars(100, 'EUR');

      expect(() => usd.add(eur)).toThrow('Currency mismatch');
      expect(() => usd.subtract(eur)).toThrow('Currency mismatch');
      expect(() => usd.isGreaterThan(eur)).toThrow('Currency mismatch');
    });

    it('throws error for invalid currency codes or non-integers', () => {
      expect(() => Money.fromCents(10.5)).toThrow('must be an integer');
      expect(() => Money.fromDollars(10, 'US')).toThrow('Invalid ISO-4217');
    });
  });

  describe('BillingCadence Value Object', () => {
    it('returns exact multipliers for each cadence', () => {
      expect(monthlyMultiplierForCadence(BillingCadence.MONTHLY)).toBe(1);
      expect(monthlyMultiplierForCadence(BillingCadence.BI_MONTHLY)).toBe(0.5);
      expect(monthlyMultiplierForCadence(BillingCadence.QUARTERLY)).toBeCloseTo(1 / 3);
      expect(monthlyMultiplierForCadence(BillingCadence.SEMI_ANNUALLY)).toBeCloseTo(1 / 6);
      expect(monthlyMultiplierForCadence(BillingCadence.ANNUALLY)).toBeCloseTo(1 / 12);
      expect(monthlyMultiplierForCadence(BillingCadence.ONE_TIME)).toBe(0);
    });
  });

  describe('Quote Aggregate Root', () => {
    it('initializes in draft status and accepts successfully', () => {
      const quote = new Quote(
        'quote-1',
        'tenant-1',
        'customer-1',
        'property-1',
        Money.fromDollars(250)
      );

      expect(quote.status).toBe('draft');
      expect(quote.totalAmount.toDollars()).toBe(250);

      const event = quote.accept();
      expect(quote.status).toBe('accepted');
      expect(quote.acceptedAt).toBeDefined();
      expect(event.quoteId).toBe('quote-1');
      expect(event.totalAmount.toDollars()).toBe(250);
      expect(quote.domainEvents).toHaveLength(1);
    });

    it('enforces invariants: cannot accept twice or accept rejected quote', () => {
      const quote = new Quote(
        'quote-2',
        'tenant-1',
        'customer-1',
        'property-1',
        Money.fromDollars(100)
      );
      quote.accept();
      expect(() => quote.accept()).toThrow('already accepted');

      const quote2 = new Quote(
        'quote-3',
        'tenant-1',
        'customer-1',
        'property-1',
        Money.fromDollars(100)
      );
      quote2.reject();
      expect(quote2.status).toBe('rejected');
      expect(() => quote2.accept()).toThrow('Cannot accept rejected quote');
    });
  });

  describe('Invoice Aggregate Root', () => {
    it('enforces positive invoice total', () => {
      expect(
        () =>
          new Invoice(
            'inv-0',
            'tenant-1',
            'customer-1',
            'job-1',
            Money.fromCents(0)
          )
      ).toThrow('must be positive');
    });

    it('enforces partial and full payment invariants', () => {
      const invoice = new Invoice(
        'inv-1',
        'tenant-1',
        'customer-1',
        'job-1',
        Money.fromDollars(200)
      );

      expect(invoice.status).toBe('unpaid');
      expect(invoice.remainingBalance.toDollars()).toBe(200);

      // 1. Partial payment of $75
      const event1 = invoice.applyPayment(Money.fromDollars(75));
      expect(event1).toBeNull();
      expect(invoice.status).toBe('partially_paid');
      expect(invoice.paidAmount.toDollars()).toBe(75);
      expect(invoice.remainingBalance.toDollars()).toBe(125);

      // 2. Reject overpayment
      expect(() => invoice.applyPayment(Money.fromDollars(150))).toThrow('exceeds remaining balance');

      // 3. Final payment of $125 completes invoice
      const event2 = invoice.applyPayment(Money.fromDollars(125));
      expect(event2).not.toBeNull();
      expect(event2?.invoiceId).toBe('inv-1');
      expect(invoice.status).toBe('paid');
      expect(invoice.remainingBalance.toDollars()).toBe(0);

      // 4. Reject payment on already paid invoice
      expect(() => invoice.applyPayment(Money.fromDollars(10))).toThrow('already fully paid');
    });

    it('enforces voiding rules', () => {
      const invoice = new Invoice(
        'inv-2',
        'tenant-1',
        'customer-1',
        'job-1',
        Money.fromDollars(100)
      );

      // Void without payments succeeds
      invoice.void();
      expect(invoice.status).toBe('void');

      // Cannot pay voided invoice
      expect(() => invoice.applyPayment(Money.fromDollars(50))).toThrow('Cannot apply payment to voided invoice');

      // Cannot void invoice with payments
      const invoiceWithPayment = new Invoice(
        'inv-3',
        'tenant-1',
        'customer-1',
        'job-1',
        Money.fromDollars(100)
      );
      invoiceWithPayment.applyPayment(Money.fromDollars(20));
      expect(() => invoiceWithPayment.void()).toThrow('Cannot void an invoice that has payments applied');
    });
  });

  describe('RecurringRevenueCalculator Domain Service', () => {
    it('accurately aggregates MRR and ARR without float truncation', () => {
      const contracts = [
        { cadence: BillingCadence.MONTHLY, recurringAmount: Money.fromDollars(100) },      // 100
        { cadence: BillingCadence.QUARTERLY, recurringAmount: Money.fromDollars(300) },    // 100
        { cadence: BillingCadence.SEMI_ANNUALLY, recurringAmount: Money.fromDollars(600) },// 100
        { cadence: BillingCadence.ANNUALLY, recurringAmount: Money.fromDollars(1200) },    // 100
        { cadence: BillingCadence.BI_MONTHLY, recurringAmount: Money.fromDollars(200) },   // 100
        { cadence: BillingCadence.ONE_TIME, recurringAmount: Money.fromDollars(500) }      // 0
      ];

      const report = RecurringRevenueCalculator.calculate(contracts);
      expect(report.activeContractsCount).toBe(6);
      expect(report.mrr.toDollars()).toBe(500);
      expect(report.arr.toDollars()).toBe(6000);
    });
  });
});
