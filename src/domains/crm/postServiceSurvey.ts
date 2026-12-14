import { PrismaClient } from '../../shared/database';

const prisma = new PrismaClient();

// Feature #20: automated post-service NPS. The rules (one survey per job, one per
// customer every 30 days, #19 SMS/email opt-outs, 7-day expiry, send 1 hour after
// completion) live in the shared SQL function queue_post_service_survey
// (shared/database/057_post_service_nps.sql) so all four backends behave the same.

/**
 * Queues the post-service survey for a job that was just completed. Never throws:
 * a survey problem must not fail the job update. Returns the survey id, or null
 * when no survey was queued (opted out, already surveyed, or CUSTOMER_PORTAL_URL unset).
 */
export async function queuePostServiceSurvey(jobId: string): Promise<string | null> {
  const portalUrl = process.env.CUSTOMER_PORTAL_URL;
  if (!portalUrl || !jobId) return null;
  try {
    const rows = await prisma.$queryRaw<{ id: string | null }[]>`SELECT queue_post_service_survey(${jobId}::uuid, ${portalUrl}::text) AS id`;
    return rows[0]?.id ?? null;
  } catch (error) {
    console.error(`Post-service survey was not queued for job ${jobId}:`, error);
    return null;
  }
}

export interface NpsSignal {
  score: number;
  category: 'promoter' | 'passive' | 'detractor';
  adjustment: number;
  respondedAt: string;
  surveyId: string;
}

/**
 * The customer's most recent NPS answer from the last 365 days, as a health-score
 * factor (promoter +10, passive 0, detractor -20), or null. Never throws.
 */
export async function customerNpsSignal(customerId: string): Promise<NpsSignal | null> {
  try {
    const rows = await prisma.$queryRaw<{ signal: NpsSignal | null }[]>`SELECT customer_nps_signal(${customerId}::uuid) AS signal`;
    return rows[0]?.signal ?? null;
  } catch (error) {
    console.error(`NPS signal unavailable for customer ${customerId}:`, error);
    return null;
  }
}
