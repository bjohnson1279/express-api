import {
  EmailAddress,
  PhoneNumber,
  Address,
  CommunicationPreferences,
  HealthScore,
  Customer,
  Property,
  CustomerHealthScoreCalculator
} from '../../../../src/domain/crm';

describe('CRM & Customer Domain - Pure Unit Tests (0 DB Dependencies)', () => {
  describe('EmailAddress Value Object', () => {
    it('normalizes valid emails to lowercase trimmed format', () => {
      const email = new EmailAddress('  John.Doe@Example.COM  ');
      expect(email.value).toBe('john.doe@example.com');
      expect(email.toString()).toBe('john.doe@example.com');
    });

    it('rejects invalid email formats or empty inputs', () => {
      expect(() => new EmailAddress('')).toThrow('cannot be empty');
      expect(() => new EmailAddress('invalid-email')).toThrow('Invalid email address format');
      expect(() => new EmailAddress('@missing-user.com')).toThrow('Invalid email address format');
    });

    it('compares equality correctly', () => {
      const a = new EmailAddress('user@test.com');
      const b = new EmailAddress('USER@test.com');
      const c = new EmailAddress('other@test.com');
      expect(a.equals(b)).toBe(true);
      expect(a.equals(c)).toBe(false);
    });
  });

  describe('PhoneNumber Value Object', () => {
    it('cleans and normalizes phone numbers with digits and plus', () => {
      const phone = new PhoneNumber('+1 (555) 123-4567');
      expect(phone.value).toBe('+15551234567');
      expect(phone.toString()).toBe('+15551234567');
    });

    it('rejects numbers with fewer than 10 digits', () => {
      expect(() => new PhoneNumber('12345')).toThrow('must contain at least 10 digits');
    });
  });

  describe('Address Value Object', () => {
    it('formats full address cleanly', () => {
      const addr = new Address('123 Main St', 'Salt Lake City', 'UT', '84101');
      expect(addr.street).toBe('123 Main St');
      expect(addr.fullAddress).toBe('123 Main St, Salt Lake City, UT 84101');
    });

    it('rejects empty street address', () => {
      expect(() => new Address('')).toThrow('Street address cannot be empty');
    });

    it('verifies address equality', () => {
      const a = new Address('123 Main St', 'SLC', 'UT', '84101');
      const b = new Address('123 main st', 'slc', 'ut', '84101');
      expect(a.equals(b)).toBe(true);
    });
  });

  describe('CommunicationPreferences & Opt-Out Invariants', () => {
    it('initializes default active preferences without opt-out timestamp', () => {
      const prefs = new CommunicationPreferences({});
      expect(prefs.smsEnabled).toBe(true);
      expect(prefs.emailEnabled).toBe(true);
      expect(prefs.isFullyOptedOut()).toBe(false);
      expect(prefs.optOutTimestamp).toBeUndefined();
    });

    it('enforces invariant: opting out of both SMS and Email automatically sets optOutTimestamp', () => {
      const prefs = new CommunicationPreferences({ smsEnabled: false, emailEnabled: false });
      expect(prefs.isFullyOptedOut()).toBe(true);
      expect(prefs.optOutTimestamp).toBeDefined();
    });

    it('enforces invariant: re-enabling either channel clears optOutTimestamp', () => {
      const optedOut = new CommunicationPreferences({ smsEnabled: false, emailEnabled: false });
      const reEnabled = optedOut.withUpdatedChannels(true, false);
      expect(reEnabled.isFullyOptedOut()).toBe(false);
      expect(reEnabled.optOutTimestamp).toBeUndefined();
    });
  });

  describe('Customer Aggregate Root', () => {
    it('creates customer with properties and default preferences', () => {
      const property = new Property('prop-1', 'cust-1', new Address('456 Elm St', 'Provo', 'UT', '84601'));
      const customer = new Customer({
        id: 'cust-1',
        tenantId: 'tenant-1',
        name: 'Jane Smith',
        email: new EmailAddress('jane@example.com'),
        phone: new PhoneNumber('801-555-9876'),
        properties: [property]
      });

      expect(customer.id).toBe('cust-1');
      expect(customer.name).toBe('Jane Smith');
      expect(customer.email?.value).toBe('jane@example.com');
      expect(customer.properties).toHaveLength(1);
      expect(customer.preferences.smsEnabled).toBe(true);
    });

    it('enforces non-empty name invariant', () => {
      expect(() => new Customer({ id: 'c1', tenantId: 't1', name: '' })).toThrow('cannot be empty');
      const customer = new Customer({ id: 'c1', tenantId: 't1', name: 'Valid Name' });
      expect(() => customer.updateName('')).toThrow('cannot be empty');
    });

    it('enforces unique property IDs on aggregate root', () => {
      const prop1 = new Property('prop-1', 'cust-1', new Address('123 First St'));
      const customer = new Customer({ id: 'cust-1', tenantId: 't1', name: 'Acme Corp', properties: [prop1] });

      expect(() => customer.addProperty(prop1)).toThrow('already linked');
    });

    it('emits CustomerPreferencesUpdatedEvent when updating preferences', () => {
      const customer = new Customer({ id: 'cust-1', tenantId: 'tenant-1', name: 'John Doe' });
      const newPrefs = new CommunicationPreferences({ smsEnabled: false, emailEnabled: false });

      const event = customer.updatePreferences(newPrefs);
      expect(customer.preferences.isFullyOptedOut()).toBe(true);
      expect(event.customerId).toBe('cust-1');
      expect(event.preferences.optOutTimestamp).toBeDefined();
      expect(customer.domainEvents).toHaveLength(1);
    });
  });

  describe('CustomerHealthScoreCalculator Domain Service', () => {
    it('calculates score with base 100, unpaid invoices, and inactivity penalties', () => {
      const score = CustomerHealthScoreCalculator.calculate({
        unpaidInvoicesCount: 2, // -30
        hasActiveContract: true, // 0
        hasRecentContact: false, // 0
        monthsSinceLastJob: 8 // -15
      });

      // 100 - 30 - 15 = 55 -> medium risk
      expect(score.score).toBe(55);
      expect(score.riskLevel).toBe('medium');
    });

    it('handles high risk churn scenario with multiple penalties', () => {
      const score = CustomerHealthScoreCalculator.calculate({
        unpaidInvoicesCount: 3, // -45 (max)
        hasActiveContract: false, // -20
        hasRecentContact: false, // 0
        monthsSinceLastJob: 15 // -30
      });

      // 100 - 45 - 20 - 30 = 5 -> high risk
      expect(score.score).toBe(5);
      expect(score.riskLevel).toBe('high');
      expect(score.isHighRisk()).toBe(true);
    });

    it('applies engagement bonus and clamps to 100', () => {
      const score = CustomerHealthScoreCalculator.calculate({
        unpaidInvoicesCount: 0,
        hasActiveContract: true,
        hasRecentContact: true,
        monthsSinceLastJob: 1
      });

      expect(score.score).toBe(100);
      expect(score.riskLevel).toBe('low');
    });
  });
});
