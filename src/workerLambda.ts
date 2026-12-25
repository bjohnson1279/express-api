import { inWorkerContext, verifyDatabaseRoles } from './shared/database';
import { processNotificationQueue } from './domains/comms/NotificationCron';
import { queueVisitReminders } from './domains/comms/PreVisitNotificationCron';
import { runHealthScoreCalculation } from './domains/crm/HealthScoreCron';
import { runJobGeneration } from './domains/dispatch/JobGenerationCron';
import { processAutoCharges } from './domains/billing/autoCharge';
import { runLowStockInventory } from './domains/dispatch/InventoryCron';
import { runAutomatedFollowups } from './domains/sales/FollowUpCron';

export type WorkerJobName =
  | 'notifications'
  | 'pre_visit_notifications'
  | 'health_scores'
  | 'job_generation'
  | 'auto_charge'
  | 'inventory_low_stock'
  | 'automated_followups';

const WORKER_JOBS: Record<WorkerJobName, () => Promise<unknown>> = {
  notifications: processNotificationQueue,
  pre_visit_notifications: queueVisitReminders,
  health_scores: runHealthScoreCalculation,
  job_generation: runJobGeneration,
  auto_charge: () => processAutoCharges(),
  inventory_low_stock: runLowStockInventory,
  automated_followups: runAutomatedFollowups,
};

let rolesVerified = false;

export interface WorkerLambdaEvent {
  job?: string;
  detail?: { job?: string };
}

export async function handler(event: WorkerLambdaEvent, context?: any) {
  if (context && typeof context === 'object') {
    context.callbackWaitsForEmptyEventLoop = false;
  }
  process.env.RUNTIME_MODE ||= 'lambda';
  process.env.ENABLE_BACKGROUND_JOBS ||= 'true';

  if (!rolesVerified) {
    await verifyDatabaseRoles();
    rolesVerified = true;
  }

  const jobName = (event?.job ?? event?.detail?.job ?? '') as WorkerJobName;
  const runner = WORKER_JOBS[jobName];
  if (!runner) {
    throw new Error(
      `Unknown worker job "${jobName}". Expected one of: ${Object.keys(WORKER_JOBS).join(', ')}`
    );
  }

  const result = await inWorkerContext(() => runner());
  return { ok: true, job: jobName, result: result ?? null };
}

export function resetWorkerStateForTest() {
  rolesVerified = false;
}
