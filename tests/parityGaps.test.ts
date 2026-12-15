const mPrisma = {
  chemicalApplicationLog: { findMany: jest.fn() },
  campaign: { findFirst: jest.fn() },
  customer: { findFirst: jest.fn() },
  property: { findFirst: jest.fn() },
  serviceContract: { create: jest.fn() },
};

jest.mock('@prisma/client', () => ({ PrismaClient: jest.fn(() => mPrisma) }));

import { getChemicalLogs } from '../src/domains/dispatch/inventoryController';
import { getCampaign } from '../src/domains/sales/marketingController';
import { createContract } from '../src/domains/crm/contractController';

const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const PROPERTY = '22222222-2222-4222-8222-222222222222';

function mockReply() {
  const res: any = { status: jest.fn(), send: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

const manager = { id: 'u-1', role: 'MANAGER', tenantId: 't-1' };
const validContract = { customerId: CUSTOMER, propertyId: PROPERTY, cadence: 'MONTHLY', startDate: '2027-01-01', recurringAmount: 89 };

describe('REST parity gaps', () => {
  beforeEach(() => jest.clearAllMocks());

  it('GET /inventory/chemical-logs is tenant scoped through the job and filters by job and technician', async () => {
    mPrisma.chemicalApplicationLog.findMany.mockResolvedValueOnce([{ id: 'log-1' }]);
    const reply = mockReply();
    await getChemicalLogs({ user: manager, query: { jobId: 'job-1', technicianId: 'tech-1' } } as any, reply);
    expect(mPrisma.chemicalApplicationLog.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { job: { tenantId: 't-1' }, jobId: 'job-1', technicianId: 'tech-1' },
      orderBy: { appliedAt: 'desc' },
    }));
    expect(reply.send).toHaveBeenCalledWith([{ id: 'log-1' }]);
  });

  it('GET /inventory/chemical-logs reports a database failure as 500', async () => {
    mPrisma.chemicalApplicationLog.findMany.mockRejectedValueOnce(new Error('down'));
    const reply = mockReply();
    await getChemicalLogs({ user: manager, query: {} } as any, reply);
    expect(reply.status).toHaveBeenCalledWith(500);
  });

  it('GET /marketing/campaigns/:id returns the tenant campaign', async () => {
    mPrisma.campaign.findFirst.mockResolvedValueOnce({ id: 'camp-1' });
    const reply = mockReply();
    await getCampaign({ user: manager, params: { id: 'camp-1' } } as any, reply);
    expect(mPrisma.campaign.findFirst).toHaveBeenCalledWith({ where: { id: 'camp-1', tenantId: 't-1' } });
    expect(reply.send).toHaveBeenCalledWith({ id: 'camp-1' });
  });

  it('GET /marketing/campaigns/:id is 404 outside the tenant and 500 on failure', async () => {
    mPrisma.campaign.findFirst.mockResolvedValueOnce(null);
    const missing = mockReply();
    await getCampaign({ user: manager, params: { id: 'other' } } as any, missing);
    expect(missing.status).toHaveBeenCalledWith(404);
    mPrisma.campaign.findFirst.mockRejectedValueOnce(new Error('down'));
    const failed = mockReply();
    await getCampaign({ user: manager, params: { id: 'x' } } as any, failed);
    expect(failed.status).toHaveBeenCalledWith(500);
  });

  it('POST /contracts creates a contract for a tenant customer and property', async () => {
    mPrisma.customer.findFirst.mockResolvedValueOnce({ id: CUSTOMER });
    mPrisma.property.findFirst.mockResolvedValueOnce({ id: PROPERTY });
    mPrisma.serviceContract.create.mockResolvedValueOnce({ id: 'sc-1' });
    const reply = mockReply();
    await createContract({ user: manager, body: validContract } as any, reply);
    expect(mPrisma.customer.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: CUSTOMER, user: { tenantId: 't-1' } } }));
    expect(mPrisma.property.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: PROPERTY, customerId: CUSTOMER } }));
    expect(mPrisma.serviceContract.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      tenantId: 't-1', customerId: CUSTOMER, propertyId: PROPERTY, cadence: 'MONTHLY', autoRenew: true, recurringAmount: 89, endDate: null,
    }) });
    expect(reply.status).toHaveBeenCalledWith(201);
  });

  it('POST /contracts accepts snake_case bodies like the other backends', async () => {
    mPrisma.customer.findFirst.mockResolvedValueOnce({ id: CUSTOMER });
    mPrisma.property.findFirst.mockResolvedValueOnce({ id: PROPERTY });
    mPrisma.serviceContract.create.mockResolvedValueOnce({ id: 'sc-2' });
    const reply = mockReply();
    await createContract({ user: manager, body: { customer_id: CUSTOMER, property_id: PROPERTY, cadence: 'ANNUALLY', start_date: '2027-01-01', end_date: '2027-12-31', auto_renew: false } } as any, reply);
    expect(mPrisma.serviceContract.create).toHaveBeenCalledWith({ data: expect.objectContaining({ autoRenew: false, recurringAmount: null }) });
    expect(reply.status).toHaveBeenCalledWith(201);
  });

  it('POST /contracts is limited to managers', async () => {
    const reply = mockReply();
    await createContract({ user: { ...manager, role: 'DISPATCHER' }, body: validContract } as any, reply);
    expect(reply.status).toHaveBeenCalledWith(403);
    expect(mPrisma.serviceContract.create).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...validContract, customerId: 'nope' }],
    [{ ...validContract, cadence: 'WEEKLY' }],
    [{ ...validContract, startDate: undefined }],
    [{ ...validContract, endDate: 'soon' }],
    [{ ...validContract, recurringAmount: 'lots' }],
  ])('POST /contracts rejects an invalid body with 400 (%#)', async body => {
    const reply = mockReply();
    await createContract({ user: manager, body } as any, reply);
    expect(reply.status).toHaveBeenCalledWith(400);
    expect(mPrisma.customer.findFirst).not.toHaveBeenCalled();
  });

  it('POST /contracts is 404 when the customer or property is not the tenant\'s', async () => {
    mPrisma.customer.findFirst.mockResolvedValueOnce(null);
    const noCustomer = mockReply();
    await createContract({ user: manager, body: validContract } as any, noCustomer);
    expect(noCustomer.status).toHaveBeenCalledWith(404);
    expect(mPrisma.property.findFirst).not.toHaveBeenCalled();

    mPrisma.customer.findFirst.mockResolvedValueOnce({ id: CUSTOMER });
    mPrisma.property.findFirst.mockResolvedValueOnce(null);
    const noProperty = mockReply();
    await createContract({ user: manager, body: validContract } as any, noProperty);
    expect(noProperty.status).toHaveBeenCalledWith(404);
    expect(mPrisma.serviceContract.create).not.toHaveBeenCalled();
  });

  it('POST /contracts reports a database failure as 500', async () => {
    mPrisma.customer.findFirst.mockRejectedValueOnce(new Error('down'));
    const reply = mockReply();
    await createContract({ user: manager, body: validContract } as any, reply);
    expect(reply.status).toHaveBeenCalledWith(500);
  });
});
