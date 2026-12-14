// Feature #20: post-service survey trigger and the NPS factor in the health score.
const mPrismaClient: any = {
  $queryRaw: jest.fn(),
  $transaction: jest.fn(async (cb: any) => cb(mPrismaClient)),
  customer: { findUnique: jest.fn() },
  invoice: { count: jest.fn() },
  job: { findFirst: jest.fn() },
  customerHealthScore: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
};
jest.mock('@prisma/client', () => ({ PrismaClient: jest.fn(() => mPrismaClient) }));

import { queuePostServiceSurvey, customerNpsSignal } from '../src/domains/crm/postServiceSurvey';
import { jobCommand } from '../src/domains/dispatch/jobService';
import { HealthScoreService } from '../src/domains/crm/HealthScoreService';

const sqlOf = (call: any[]) => (call[0] as TemplateStringsArray).join('?');
const actor = { id: '00000000-0000-0000-0000-000000000003', tenantId: '00000000-0000-0000-0000-000000000001', role: 'MANAGER' } as any;
const ORIGINAL_URL = process.env.CUSTOMER_PORTAL_URL;

describe('Feature #20: post-service NPS automation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CUSTOMER_PORTAL_URL = 'https://portal.example.test';
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    if (ORIGINAL_URL === undefined) delete process.env.CUSTOMER_PORTAL_URL;
    else process.env.CUSTOMER_PORTAL_URL = ORIGINAL_URL;
  });

  describe('queuePostServiceSurvey', () => {
    it('calls the shared SQL function with the job and portal URL', async () => {
      mPrismaClient.$queryRaw.mockResolvedValueOnce([{ id: 'survey-1' }]);
      await expect(queuePostServiceSurvey('job-1')).resolves.toBe('survey-1');
      const call = mPrismaClient.$queryRaw.mock.calls[0];
      expect(sqlOf(call)).toContain('queue_post_service_survey(');
      expect(call.slice(1)).toEqual(['job-1', 'https://portal.example.test']);
    });

    it('returns null when the SQL function queued nothing (opted out or already surveyed)', async () => {
      mPrismaClient.$queryRaw.mockResolvedValueOnce([{ id: null }]);
      await expect(queuePostServiceSurvey('job-1')).resolves.toBeNull();
    });

    it('does nothing without CUSTOMER_PORTAL_URL', async () => {
      delete process.env.CUSTOMER_PORTAL_URL;
      await expect(queuePostServiceSurvey('job-1')).resolves.toBeNull();
      expect(mPrismaClient.$queryRaw).not.toHaveBeenCalled();
    });

    it('never throws, so a survey failure cannot fail the job update', async () => {
      mPrismaClient.$queryRaw.mockRejectedValueOnce(new Error('function does not exist'));
      await expect(queuePostServiceSurvey('job-1')).resolves.toBeNull();
      expect(console.error).toHaveBeenCalled();
    });
  });

  describe('jobCommand trigger', () => {
    it.each(['update', 'clock_out'])('queues a survey when %s completes the job', async (action) => {
      mPrismaClient.$queryRaw
        .mockResolvedValueOnce([{ result: { id: 'job-1', status: 'completed' } }])
        .mockResolvedValueOnce([{ id: 'survey-1' }]);
      const result = await jobCommand(actor, action, { id: 'job-1', status: 'completed' });
      expect(result).toEqual({ id: 'job-1', status: 'completed' });
      expect(mPrismaClient.$queryRaw).toHaveBeenCalledTimes(2);
      expect(sqlOf(mPrismaClient.$queryRaw.mock.calls[1])).toContain('queue_post_service_survey(');
    });

    it('does not queue a survey for other statuses or actions', async () => {
      mPrismaClient.$queryRaw.mockResolvedValueOnce([{ result: { id: 'job-1', status: 'in_progress' } }]);
      await jobCommand(actor, 'clock_in', { id: 'job-1' });
      mPrismaClient.$queryRaw.mockResolvedValueOnce([{ result: { id: 'job-1', status: 'completed' } }]);
      await jobCommand(actor, 'record_signature', { id: 'job-1' });
      expect(mPrismaClient.$queryRaw).toHaveBeenCalledTimes(2);
    });

    it('still returns the completed job when the survey cannot be queued', async () => {
      mPrismaClient.$queryRaw
        .mockResolvedValueOnce([{ result: { id: 'job-1', status: 'completed' } }])
        .mockRejectedValueOnce(new Error('boom'));
      await expect(jobCommand(actor, 'clock_out', { id: 'job-1' })).resolves.toEqual({ id: 'job-1', status: 'completed' });
    });
  });

  describe('NPS in the health score', () => {
    const detractor = { score: 3, category: 'detractor', adjustment: -20, respondedAt: '2026-12-01T00:00:00Z', surveyId: 's-1' };

    function healthyCustomer() {
      mPrismaClient.customer.findUnique.mockResolvedValueOnce({ id: 'c-1' });
      mPrismaClient.invoice.count.mockResolvedValueOnce(0);
      mPrismaClient.job.findFirst.mockResolvedValueOnce({ scheduledStart: new Date() });
      mPrismaClient.customerHealthScore.findFirst.mockResolvedValueOnce(null);
      mPrismaClient.customerHealthScore.create.mockImplementationOnce(({ data }: any) => Promise.resolve(data));
    }

    it('reads the shared NPS signal', async () => {
      mPrismaClient.$queryRaw.mockResolvedValueOnce([{ signal: detractor }]);
      await expect(customerNpsSignal('c-1')).resolves.toEqual(detractor);
      expect(sqlOf(mPrismaClient.$queryRaw.mock.calls[0])).toContain('customer_nps_signal(');
    });

    it('lowers the score and raises risk for a recent detractor', async () => {
      healthyCustomer();
      mPrismaClient.$queryRaw
        .mockResolvedValueOnce([{ signal: detractor }])
        .mockResolvedValueOnce([{ id: 'c-1' }]);
      const result: any = await new HealthScoreService().calculateForCustomer('c-1');
      expect(result.score).toBe(80);
      expect(result.riskLevel).toBe('medium');
      expect(result.factors.nps).toEqual(detractor);
    });

    it('caps a promoter bonus at 100', async () => {
      healthyCustomer();
      mPrismaClient.$queryRaw
        .mockResolvedValueOnce([{ signal: { ...detractor, score: 10, category: 'promoter', adjustment: 10 } }])
        .mockResolvedValueOnce([{ id: 'c-1' }]);
      const result: any = await new HealthScoreService().calculateForCustomer('c-1');
      expect(result.score).toBe(100);
      expect(result.factors.nps.category).toBe('promoter');
    });

    it('leaves the score alone when there is no recent answer or the signal fails', async () => {
      healthyCustomer();
      mPrismaClient.$queryRaw
        .mockRejectedValueOnce(new Error('function does not exist'))
        .mockResolvedValueOnce([{ id: 'c-1' }]);
      const result: any = await new HealthScoreService().calculateForCustomer('c-1');
      expect(result.score).toBe(100);
      expect(result.factors.nps).toBeUndefined();
    });
  });
});
