import { FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '../../shared/database';

const prisma = new PrismaClient();

const CADENCES = ['ONE_TIME', 'MONTHLY', 'BI_MONTHLY', 'QUARTERLY', 'SEMI_ANNUALLY', 'ANNUALLY'];
const CONTRACT_WRITERS = ['SUPER_ADMIN', 'MANAGER'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getContracts = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const contracts = await prisma.serviceContract.findMany({
      where: { tenantId: (req as any).user.tenantId },
      include: {
        customer: true,
        property: true
      }
    });
    reply.send(contracts);
  } catch (error) {
    console.error('Error fetching contracts:', error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

const isDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** POST /contracts: same rules as FastAPI and Laravel (managers only, customer and property must be the tenant's). */
export const createContract = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const user = (req as any).user;
    if (!CONTRACT_WRITERS.includes(user?.role)) return reply.status(403).send({ error: 'Insufficient permissions' });
    const body = (req.body as any) || {};
    const customerId = body.customerId ?? body.customer_id;
    const propertyId = body.propertyId ?? body.property_id;
    const startDate = body.startDate ?? body.start_date;
    const endDate = body.endDate ?? body.end_date;
    const recurringAmount = body.recurringAmount ?? body.recurring_amount;
    const autoRenew = body.autoRenew ?? body.auto_renew;
    if (!UUID.test(String(customerId ?? '')) || !UUID.test(String(propertyId ?? ''))) {
      return reply.status(400).send({ error: 'customerId and propertyId must be UUIDs' });
    }
    if (!CADENCES.includes(body.cadence)) return reply.status(400).send({ error: `cadence must be one of ${CADENCES.join(', ')}` });
    if (!isDate(startDate)) return reply.status(400).send({ error: 'startDate is required' });
    if (endDate != null && !isDate(endDate)) return reply.status(400).send({ error: 'endDate must be a date' });
    if (recurringAmount != null && !Number.isFinite(Number(recurringAmount))) {
      return reply.status(400).send({ error: 'recurringAmount must be a number' });
    }

    const customer = await prisma.customer.findFirst({ where: { id: customerId, user: { tenantId: user.tenantId } }, select: { id: true } });
    const property = customer && await prisma.property.findFirst({ where: { id: propertyId, customerId }, select: { id: true } });
    if (!customer || !property) return reply.status(404).send({ error: 'Customer or property not found' });

    const contract = await prisma.serviceContract.create({
      data: {
        tenantId: user.tenantId,
        customerId,
        propertyId,
        cadence: body.cadence,
        startDate: new Date(startDate),
        endDate: endDate ? new Date(endDate) : null,
        autoRenew: autoRenew == null ? true : Boolean(autoRenew),
        recurringAmount: recurringAmount == null ? null : Number(recurringAmount),
      },
    });
    reply.status(201).send(contract);
  } catch (error) {
    console.error('Error creating contract:', error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};
