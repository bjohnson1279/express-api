import { SessionActor } from '../../shared/auth/session';
import { FastifyRequest, FastifyReply } from 'fastify';
import { customerBooking } from '../dispatch/customerBooking';
import { PrismaClient } from '../../shared/database';
import { PrismaCustomerRepository } from '../../infrastructure/crm/PrismaCustomerRepository';
import { UpdateCustomerPreferencesUseCase } from '../../application/crm/UpdateCustomerPreferencesUseCase';
import { GetCustomerProfileUseCase } from '../../application/crm/GetCustomerProfileUseCase';

const prisma = new PrismaClient();
const customerRepository = new PrismaCustomerRepository(prisma);
const updatePreferencesUseCase = new UpdateCustomerPreferencesUseCase(customerRepository);
const getCustomerProfileUseCase = new GetCustomerProfileUseCase(customerRepository);

export const getCustomers = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const tenantId = ((req as any).user as SessionActor).tenantId;
    const customers = await prisma.customer.findMany({
      where: { user: { tenantId } },
      include: {
        user: { select: { id: true, tenantId: true, email: true, role: true, createdAt: true, updatedAt: true } },
        properties: true
      }
    });
    reply.send(customers);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const getCustomer = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    const customer = await prisma.customer.findFirst({
      where: { id, user: { tenantId: ((req as any).user as SessionActor).tenantId } },
      include: {
        user: { select: { id: true, tenantId: true, email: true, role: true, createdAt: true, updatedAt: true } },
        properties: true,
        contracts: true,
        jobs: {
          orderBy: { scheduledStart: 'asc' }
        },
        contactLogs: {
          include: { user: { select: { id: true, tenantId: true, email: true, role: true, createdAt: true, updatedAt: true } } },
          orderBy: { chronologicalTimestamp: 'desc' }
        },
        internalNotes: {
          include: { author: { select: { id: true, tenantId: true, email: true, role: true, createdAt: true, updatedAt: true } } },
          orderBy: { createdAt: 'desc' }
        }
      }
    });
    if (!customer) {
      return reply.status(404).send({ error: 'Not found' });
    }
    reply.send(customer);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

// The signed-in customer's own account. Staff-only records (internal notes, contact logs) stay out.
export const getOwnAccount = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id: userId, tenantId } = (req as any).user as SessionActor;
    const customer = await prisma.customer.findFirst({
      where: { userId, user: { tenantId } },
      select: {
        id: true,
        name: true,
        properties: { select: { id: true, address: true, city: true, state: true, zipCode: true } },
        contracts: { where: { status: 'active' }, select: { id: true, cadence: true, recurringAmount: true, status: true, startDate: true } },
        jobs: { select: { id: true, status: true, scheduledStart: true, scheduledEnd: true, propertyId: true }, orderBy: { scheduledStart: 'asc' } }
      }
    });
    if (!customer) return reply.status(404).send({ error: 'Not found' });
    // Which visits the customer may move or cancel online. The account still loads if this check fails.
    const changeable: string[] = await customerBooking((req as any).user, 'changeable').catch(() => []);
    const jobs = customer.jobs.map(job => ({ ...job, canChange: changeable.includes(job.id) }));
    reply.header('Cache-Control', 'no-store').send({ ...customer, jobs });
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const getPreferences = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    const tenantId = ((req as any).user as SessionActor).tenantId;
    const customer = await customerRepository.findById(id, tenantId);
    if (!customer) return reply.status(404).send({ error: 'Not found' });

    let prefs = await prisma.notificationPreference.findUnique({
      where: { customerId: id }
    });
    if (!prefs) {
      prefs = await prisma.notificationPreference.create({
        data: { customerId: id }
      });
    }
    reply.send(prefs);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const updatePreferences = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    const tenantId = ((req as any).user as SessionActor).tenantId;
    const owned = await prisma.customer.findFirst({ where: { id, user: { tenantId } }, select: { id: true } });
    if (!owned) return reply.status(404).send({ error: 'Not found' });

    const body = req.body as any;
    // Execute DDD Use Case enforcing domain opt-out invariants inside Customer aggregate root
    await updatePreferencesUseCase.execute(id, tenantId, {
      smsEnabled: body.smsEnabled,
      emailEnabled: body.emailEnabled,
      voiceEnabled: body.voiceEnabled,
      pushEnabled: body.pushEnabled,
      quietHoursStart: body.quietHoursStart,
      quietHoursEnd: body.quietHoursEnd
    });

    const prefs = await prisma.notificationPreference.findUnique({
      where: { customerId: id }
    });
    reply.send(prefs);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};
