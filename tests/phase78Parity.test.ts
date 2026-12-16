const mPrisma: any = {
  job: { findUnique: jest.fn(), update: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() },
  customer: { findUnique: jest.fn() },
  invoice: { count: jest.fn(), findMany: jest.fn() },
  surveyResponse: { findFirst: jest.fn() },
  customerHealthScore: { findMany: jest.fn() },
  territory: { findMany: jest.fn() },
  $queryRaw: jest.fn(),
  $transaction: jest.fn(),
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mPrisma),
}));

import { isWithinQuietHours } from '../src/domains/comms/NotificationCron';
import { HealthScoreService } from '../src/domains/crm/HealthScoreService';
import { rescheduleBooking, cancelBooking } from '../src/domains/dispatch/bookingController';
import { exportReport } from '../src/domains/analytics/analyticsController';

function mockReply() {
  const res: any = { status: jest.fn(), send: jest.fn(), header: jest.fn(), type: jest.fn() };
  res.status.mockReturnValue(res);
  res.header.mockReturnValue(res);
  res.type.mockReturnValue(res);
  return res;
}

describe('Express Phase 7-8 Parity Tests (#19, #20, #21, #25)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BOOKING_BLACKOUT_DATES;
    delete process.env.BOOKING_MIN_NOTICE_HOURS;
  });

  it('#19 isWithinQuietHours handles same-day and overnight quiet windows', () => {
    const t23 = new Date('2026-12-15T23:30:00Z');
    const t06 = new Date('2026-12-15T06:30:00Z');
    const t12 = new Date('2026-12-15T12:00:00Z');
    expect(isWithinQuietHours('22:00', '07:00', t23)).toBe(true);
    expect(isWithinQuietHours('22:00', '07:00', t06)).toBe(true);
    expect(isWithinQuietHours('22:00', '07:00', t12)).toBe(false);
    expect(isWithinQuietHours('11:00', '13:00', t12)).toBe(true);
    expect(isWithinQuietHours(null, null, t12)).toBe(false);
  });

  it('#20 HealthScoreService incorporates latest NPS detractor score into calculation', async () => {
    mPrisma.customer.findUnique.mockResolvedValueOnce({ id: 'c1' });
    mPrisma.invoice.count.mockResolvedValueOnce(0);
    mPrisma.job.findFirst.mockResolvedValueOnce({ scheduledStart: new Date() });
    mPrisma.$queryRaw.mockResolvedValueOnce([{ signal: { score: 4, category: 'detractor', adjustment: -20 } }]);
    mPrisma.$transaction.mockImplementationOnce(async (fn: any) =>
      fn({
        $queryRaw: jest.fn(),
        customerHealthScore: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(({ data }: any) => data),
        },
      })
    );

    const svc = new HealthScoreService();
    const result = await svc.calculateForCustomer('c1');
    expect(result.score).toBe(80);
    expect((result.factors as any).nps).toEqual({ score: 4, category: 'detractor', adjustment: -20 });
  });

  it('#21 rescheduleBooking and cancelBooking enforce blackout dates, min notice, and update jobs', async () => {
    process.env.BOOKING_BLACKOUT_DATES = '2026-12-25';
    const blackoutReply = mockReply();
    await rescheduleBooking({ params: { jobId: 'j1' }, body: { date: '2026-12-25', time: '10:00' } } as any, blackoutReply);
    expect(blackoutReply.status).toHaveBeenCalledWith(400);

    // Too close (< 24h notice)
    mPrisma.job.findUnique.mockResolvedValueOnce({ id: 'j1', status: 'scheduled', scheduledStart: new Date(Date.now() + 2 * 3600 * 1000) });
    const noticeReply = mockReply();
    await rescheduleBooking({ params: { jobId: 'j1' }, body: { date: '2026-12-28', time: '10:00' } } as any, noticeReply);
    expect(noticeReply.status).toHaveBeenCalledWith(400);

    // Valid reschedule (> 24h notice)
    const farFuture = new Date(Date.now() + 72 * 3600 * 1000);
    mPrisma.job.findUnique.mockResolvedValueOnce({ id: 'j1', status: 'scheduled', scheduledStart: farFuture });
    mPrisma.job.update.mockResolvedValueOnce({ id: 'j1', status: 'scheduled' });
    const okReschedule = mockReply();
    await rescheduleBooking({ params: { jobId: 'j1' }, body: { date: '2026-12-28', time: '10:00' } } as any, okReschedule);
    expect(okReschedule.send).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1', rescheduled: true }));

    // Valid cancel
    mPrisma.job.findUnique.mockResolvedValueOnce({ id: 'j1', status: 'scheduled', scheduledStart: farFuture });
    mPrisma.job.update.mockResolvedValueOnce({ id: 'j1', status: 'cancelled' });
    const okCancel = mockReply();
    await cancelBooking({ params: { jobId: 'j1' } } as any, okCancel);
    expect(okCancel.send).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1', status: 'cancelled', cancelled: true }));
  });

  it('#25 exportReport supports churn and territory templates', async () => {
    mPrisma.customerHealthScore.findMany.mockResolvedValueOnce([
      { customerId: 'c1', customer: { name: 'Acme' }, score: 45, riskLevel: 'high', calculatedAt: '2026-12-15' },
    ]);
    const churnReply = mockReply();
    await exportReport({ query: { type: 'churn', format: 'csv' } } as any, churnReply);
    expect(churnReply.send).toHaveBeenCalledWith(expect.stringContaining('Acme'));

    mPrisma.territory.findMany.mockResolvedValueOnce([
      { name: 'North Zone', isActive: true, quotaTarget: 50000 },
    ]);
    const terrReply = mockReply();
    await exportReport({ query: { type: 'territory', format: 'csv' } } as any, terrReply);
    expect(terrReply.send).toHaveBeenCalledWith(expect.stringContaining('North Zone'));
  });
});
