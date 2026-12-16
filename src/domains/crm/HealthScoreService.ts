import { PrismaClient } from '../../shared/database';

const prisma = new PrismaClient();

export class HealthScoreService {
  async calculateForCustomer(customerId: string) {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId }
    });

    if (!customer) {
      throw new Error(`Customer with ID ${customerId} not found`);
    }

    let score = 100;
    const factors: Record<string, any> = {};

    // 1. Check unpaid invoices
    const unpaidInvoices = await prisma.invoice.count({
      where: {
        job: { customerId: customerId },
        status: 'unpaid'
      }
    });

    if (unpaidInvoices > 0) {
      const deduction = Math.min(unpaidInvoices * 15, 45); // Max 45 points deduction
      score -= deduction;
      factors['unpaidInvoices'] = { count: unpaidInvoices, deduction };
    }

    // 2. Check time since last job
    const lastJob = await prisma.job.findFirst({
      where: {
        customerId: customerId,
        status: 'completed'
      },
      orderBy: { scheduledStart: 'desc' }
    });

    if (lastJob && lastJob.scheduledStart) {
      const monthsSinceLastJob = (Date.now() - lastJob.scheduledStart.getTime()) / (1000 * 60 * 60 * 24 * 30);
      if (monthsSinceLastJob > 12) {
        score -= 30;
        factors['inactivity'] = { monthsSinceLastJob: Math.round(monthsSinceLastJob), deduction: 30 };
      } else if (monthsSinceLastJob > 6) {
        score -= 15;
        factors['inactivity'] = { monthsSinceLastJob: Math.round(monthsSinceLastJob), deduction: 15 };
      }
    } else {
      score -= 10;
      factors['inactivity'] = { reason: 'no_completed_jobs', deduction: 10 };
    }

    // 3. Check latest NPS survey response (Feature #20)
    if (typeof (prisma as any).surveyResponse?.findFirst === 'function') {
      const latestSurvey = await (prisma as any).surveyResponse.findFirst({
        where: { survey: { customerId } },
        orderBy: { respondedAt: 'desc' }
      });
      if (latestSurvey && typeof latestSurvey.npsScore === 'number') {
        const nps = latestSurvey.npsScore;
        const adjustment = nps <= 6 ? -20 : nps <= 8 ? -5 : 5;
        const category = nps <= 6 ? 'detractor' : nps <= 8 ? 'passive' : 'promoter';
        score += adjustment;
        factors['nps'] = { score: nps, category, adjustment };
      }
    }

    // Ensure score is between 0 and 100
    score = Math.max(0, Math.min(100, score));

    // Determine risk level
    let riskLevel = 'low';
    if (score <= 50) {
      riskLevel = 'high';
    } else if (score <= 80) {
      riskLevel = 'medium';
    }

    // Save to database
    const healthScore = await prisma.$transaction(async tx => {
      // SQL permits score history; serialize refreshes on the customer instead of
      // assuming a customer_id unique constraint that does not exist.
      await tx.$queryRaw`SELECT id FROM customers WHERE id = ${customerId}::uuid FOR UPDATE`;
      const existing = await tx.customerHealthScore.findFirst({
        where: { customerId }, orderBy: [{ calculatedAt: 'desc' }, { id: 'desc' }]
      });
      const data = { score, riskLevel, factors, calculatedAt: new Date() };
      return existing
        ? tx.customerHealthScore.update({ where: { id: existing.id }, data })
        : tx.customerHealthScore.create({ data: { customerId, ...data } });
    });

    return healthScore;
  }

  async calculateForAllCustomers() {
    console.log('Starting health score calculation for all customers...');
    const customers = await prisma.customer.findMany({
      select: { id: true }
    });

    let successCount = 0;
    let errorCount = 0;

    for (const customer of customers) {
      try {
        await this.calculateForCustomer(customer.id);
        successCount++;
      } catch (error) {
        console.error(`Error calculating health score for customer ${customer.id}:`, error);
        errorCount++;
      }
    }

    console.log(`Finished health score calculation. Success: ${successCount}, Errors: ${errorCount}`);
  }
}
