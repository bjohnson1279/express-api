import {
  GeoCoordinate,
  TerritoryPolygon,
  AgreementSignature,
  ServiceAgreement,
  Territory,
  SalesCampaign,
  TerritoryPerformanceCalculator
} from '../../../../src/domain/sales';
import { Money } from '../../../../src/domain/billing';

describe('Sales & Agreements Domain - Pure Unit Tests (0 DB Dependencies)', () => {
  describe('GeoCoordinate Value Object', () => {
    it('creates valid coordinate within ranges', () => {
      const coord = new GeoCoordinate(40.7608, -111.8910);
      expect(coord.lat).toBe(40.7608);
      expect(coord.lng).toBe(-111.8910);
      expect(coord.toString()).toBe('(40.7608, -111.891)');
    });

    it('rejects latitudes outside [-90, 90]', () => {
      expect(() => new GeoCoordinate(91.0, 0)).toThrow('must be between -90 and 90');
      expect(() => new GeoCoordinate(-90.5, 0)).toThrow('must be between -90 and 90');
    });

    it('rejects longitudes outside [-180, 180]', () => {
      expect(() => new GeoCoordinate(0, 181.0)).toThrow('must be between -180 and 180');
      expect(() => new GeoCoordinate(0, -180.1)).toThrow('must be between -180 and 180');
    });

    it('verifies coordinate equality with precision tolerance', () => {
      const a = new GeoCoordinate(40.7608, -111.8910);
      const b = new GeoCoordinate(40.7608, -111.8910);
      const c = new GeoCoordinate(40.7609, -111.8910);
      expect(a.equals(b)).toBe(true);
      expect(a.equals(c)).toBe(false);
    });
  });

  describe('TerritoryPolygon Value Object', () => {
    it('creates polygon with at least 3 coordinates', () => {
      const poly = new TerritoryPolygon([
        [0, 0],
        [0, 10],
        [10, 10],
        [10, 0]
      ]);
      expect(poly.coordinates).toHaveLength(4);
    });

    it('rejects polygons with fewer than 3 coordinates', () => {
      expect(() => new TerritoryPolygon([[0, 0], [1, 1]])).toThrow('must contain at least 3 coordinates');
    });

    it('computes point containment accurately using ray casting', () => {
      // Square polygon: (0,0) -> (0,10) -> (10,10) -> (10,0)
      const poly = new TerritoryPolygon([
        [0, 0],
        [0, 10],
        [10, 10],
        [10, 0]
      ]);

      const insidePoint = new GeoCoordinate(5, 5);
      const outsidePoint = new GeoCoordinate(15, 15);

      expect(poly.containsPoint(insidePoint)).toBe(true);
      expect(poly.containsPoint(outsidePoint)).toBe(false);
    });
  });

  describe('ServiceAgreement Aggregate Root', () => {
    const makeAgreement = () => new ServiceAgreement({
      id: 'agree-1',
      tenantId: 'tenant-1',
      customerId: 'cust-1',
      propertyId: 'prop-1',
      cadence: 'monthly',
      recurringAmount: Money.fromDollars(150.0),
      startDate: new Date('2026-11-01')
    });

    it('initializes in draft status with zero events', () => {
      const agreement = makeAgreement();
      expect(agreement.status).toBe('draft');
      expect(agreement.signature).toBeNull();
      expect(agreement.domainEvents).toHaveLength(0);
    });

    it('transitions to sent when sending', () => {
      const agreement = makeAgreement();
      agreement.send();
      expect(agreement.status).toBe('sent');
    });

    it('signs agreement, records signature, and emits AgreementSignedEvent', () => {
      const agreement = makeAgreement();
      agreement.send();
      const event = agreement.sign('<svg>signature</svg>', 'Jane Customer');

      expect(agreement.status).toBe('signed');
      expect(agreement.signature?.signerName).toBe('Jane Customer');
      expect(agreement.signature?.signatureSvg).toBe('<svg>signature</svg>');
      expect(agreement.domainEvents).toHaveLength(1);
      expect(event.agreementId).toBe('agree-1');
      expect(event.recurringAmount.toDollars()).toBe(150.0);
    });

    it('enforces invariant: cannot sign already signed or cancelled agreement', () => {
      const agreement = makeAgreement();
      agreement.sign('<svg>sig1</svg>');
      expect(() => agreement.sign('<svg>sig2</svg>')).toThrow('is already signed');

      const cancelledAgreement = makeAgreement();
      cancelledAgreement.cancel('Customer declined');
      expect(() => cancelledAgreement.sign('<svg>sig3</svg>')).toThrow('Cannot sign cancelled agreement');
    });

    it('cancels agreement and emits AgreementCancelledEvent', () => {
      const agreement = makeAgreement();
      const event = agreement.cancel('Price too high');

      expect(agreement.status).toBe('cancelled');
      expect(event.reason).toBe('Price too high');
      expect(agreement.domainEvents).toHaveLength(1);
    });
  });

  describe('Territory Aggregate Root', () => {
    it('creates territory and updates properties', () => {
      const polygon = new TerritoryPolygon([[40, -111], [40, -112], [41, -112]]);
      const territory = new Territory({
        id: 'terr-1',
        tenantId: 't1',
        name: 'Downtown Salt Lake',
        polygon,
        quotaTarget: Money.fromDollars(50000)
      });

      expect(territory.name).toBe('Downtown Salt Lake');
      expect(territory.isActive).toBe(true);
      expect(territory.quotaTarget.toDollars()).toBe(50000);

      territory.assignRep('rep-123');
      expect(territory.assignedRepId).toBe('rep-123');

      territory.deactivate();
      expect(territory.isActive).toBe(false);
    });

    it('enforces non-empty name invariant', () => {
      const polygon = new TerritoryPolygon([[0, 0], [0, 1], [1, 1]]);
      expect(() => new Territory({ id: 't1', tenantId: 't1', name: '', polygon })).toThrow('cannot be empty');
    });
  });

  describe('SalesCampaign Aggregate Root', () => {
    it('enforces endDate >= startDate invariant', () => {
      expect(() => new SalesCampaign({
        id: 'c1',
        tenantId: 't1',
        name: 'Fall Promo',
        startDate: new Date('2026-10-15'),
        endDate: new Date('2026-10-01')
      })).toThrow('cannot precede start date');
    });

    it('transitions lifecycle correctly', () => {
      const campaign = new SalesCampaign({
        id: 'c1',
        tenantId: 't1',
        name: 'Spring Launch',
        budget: Money.fromDollars(10000)
      });

      expect(campaign.status).toBe('draft');
      campaign.activate();
      expect(campaign.status).toBe('active');
      campaign.pause();
      expect(campaign.status).toBe('paused');
      campaign.complete();
      expect(campaign.status).toBe('completed');
    });
  });

  describe('TerritoryPerformanceCalculator Domain Service', () => {
    it('calculates conversion and penetration rates', () => {
      const metrics = TerritoryPerformanceCalculator.calculate({
        totalPins: 200,
        pitched: 80,
        sold: 20,
        notHome: 70,
        notInterested: 30,
        dnkCount: 15,
        quotaTarget: Money.fromDollars(10000),
        actualRevenue: Money.fromDollars(7500)
      });

      // conversionRate: 20 / 80 = 25%
      expect(metrics.conversionRate).toBe(25);
      // penetrationRate: 20 / 200 = 10%
      expect(metrics.penetrationRate).toBe(10);
      // quotaAttainment: 7500 / 10000 = 75%
      expect(metrics.quotaAttainmentRate).toBe(75);
    });

    it('safely handles zero division when no pins pitched', () => {
      const metrics = TerritoryPerformanceCalculator.calculate({
        totalPins: 0,
        pitched: 0,
        sold: 0,
        notHome: 0,
        notInterested: 0,
        dnkCount: 0
      });

      expect(metrics.conversionRate).toBe(0);
      expect(metrics.penetrationRate).toBe(0);
      expect(metrics.quotaAttainmentRate).toBe(0);
    });
  });
});
