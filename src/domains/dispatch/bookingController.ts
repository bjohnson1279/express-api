import { FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '../../shared/database';

const prisma = new PrismaClient();
const DEFAULT_SLOTS = ['08:00', '10:00', '12:00', '14:00'];

// GET /api/v1/booking/slots?date=YYYY-MM-DD
export const getAvailableSlots = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { date, tenantId } = (req.query as any);
    if (!date) return reply.status(400).send({ error: 'Date is required' });

    const dayStart = new Date(`${date}T00:00:00Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);

    let existingJobs: { scheduledStart?: Date | string | null; scheduledEnd?: Date | string | null }[] = [];
    let techCapacity = 1;

    if (typeof (prisma as any).job?.findMany === 'function' && !Number.isNaN(dayStart.getTime())) {
      const found = await (prisma as any).job.findMany({
        where: {
          ...(tenantId ? { tenantId } : {}),
          status: { notIn: ['cancelled'] },
          scheduledStart: { lt: dayEnd },
          scheduledEnd: { gt: dayStart },
        },
        select: { scheduledStart: true, scheduledEnd: true },
      });
      if (Array.isArray(found)) existingJobs = found;
    }

    if (typeof (prisma as any).technician?.count === 'function') {
      const activeTechs = await (prisma as any).technician.count({
        where: { status: { not: 'off_duty' } },
      });
      if (typeof activeTechs === 'number' && activeTechs > 0) {
        techCapacity = activeTechs;
      }
    }

    const result = DEFAULT_SLOTS.map((time) => {
      const slotStart = new Date(`${date}T${time}:00Z`).getTime();
      const slotEnd = slotStart + 2 * 60 * 60 * 1000;
      const overlapping = existingJobs.filter((j) => {
        const jStart = j.scheduledStart ? new Date(j.scheduledStart).getTime() : NaN;
        const jEnd = j.scheduledEnd ? new Date(j.scheduledEnd).getTime() : jStart + 2 * 60 * 60 * 1000;
        return !Number.isNaN(jStart) && jStart < slotEnd && jEnd > slotStart;
      }).length;
      return { time, available: overlapping < techCapacity };
    });

    reply.send(result);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

// POST /api/v1/booking
export const createBooking = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { tenantId, customerId, propertyId, date, time } = (req.body as any);

    if (!tenantId || !customerId || !propertyId || !date || !time) {
      return reply.status(400).send({ error: 'Missing required booking fields' });
    }

    const startDt = new Date(`${date}T${time}:00Z`);
    const endDt = new Date(startDt.getTime() + 2 * 60 * 60 * 1000); // 2-hour job window

    // Phase 5: Auto-approve bookings for repeat customers (prior completed/invoiced job or active contract)
    let isRepeatCustomer = false;
    if (typeof (prisma as any).job?.count === 'function') {
      const priorJobs = await (prisma as any).job.count({
        where: { tenantId, customerId, status: { in: ['completed', 'invoiced'] } },
      });
      if (priorJobs > 0) isRepeatCustomer = true;
    }
    if (!isRepeatCustomer && typeof (prisma as any).serviceContract?.count === 'function') {
      const activeContracts = await (prisma as any).serviceContract.count({
        where: { tenantId, customerId, status: 'active' },
      });
      if (activeContracts > 0) isRepeatCustomer = true;
    }

    const status = isRepeatCustomer ? 'scheduled' : 'draft';

    const job = await prisma.job.create({
      data: {
        tenantId,
        customerId,
        propertyId,
        status,
        scheduledStart: startDt,
        scheduledEnd: endDt,
      },
    });

    reply.status(201).send({ ...job, autoApproved: isRepeatCustomer });
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};
