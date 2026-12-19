import { PrismaInvoiceRepository } from '../src/infrastructure/billing/PrismaInvoiceRepository';
import { PrismaQuoteRepository } from '../src/infrastructure/billing/PrismaQuoteRepository';
import { PrismaCustomerRepository } from '../src/infrastructure/crm/PrismaCustomerRepository';
import { Customer, CommunicationPreferences, HealthScore } from '../src/domain/crm';

// Sparse rows: the shapes older data and partial includes produce.
const bareInvoice = { id: 'inv-2', jobId: 'job-2', totalAmount: '40', status: null, createdAt: null, job: null, payments: null };

describe('Prisma repositories with sparse rows', () => {
  it('invoice repository falls back for missing job, payments, status and tenant', async () => {
    const viaCustomer = { ...bareInvoice, id: 'inv-3', status: 'PAID', job: { customerId: 'c-9', customer: { user: { tenantId: 't-from-user' } } }, payments: [{ status: 'completed', amount: '40' }] };
    const prisma: any = {
      invoice: {
        findFirst: jest.fn()
          .mockResolvedValueOnce(bareInvoice)
          .mockResolvedValueOnce(viaCustomer)
          .mockResolvedValueOnce(bareInvoice)
          .mockResolvedValueOnce(null),
        findMany: jest.fn()
          .mockResolvedValueOnce([bareInvoice, viaCustomer])
          .mockResolvedValueOnce([bareInvoice, { ...viaCustomer, job: { tenantId: 't-job', customerId: 'c-job' } }]),
      },
    };
    const repo = new PrismaInvoiceRepository(prisma);

    const bare = await repo.findById('inv-2');
    expect(bare).toMatchObject({ tenantId: '', customerId: '', status: 'unpaid' });
    expect(bare?.remainingBalance.toDollars()).toBe(40);
    expect(await repo.findById('inv-3')).toMatchObject({ tenantId: 't-from-user', customerId: 'c-9', status: 'paid' });
    expect(await repo.findByJobId('job-2')).toMatchObject({ tenantId: '', status: 'unpaid' });
    expect(await repo.findByJobId('missing')).toBeNull();

    const outstanding = await repo.findOutstanding();
    expect(outstanding.map(i => i.tenantId)).toEqual(['', 't-from-user']);
    expect(prisma.invoice.findMany.mock.calls[0][0].where).toEqual({ status: { in: ['unpaid', 'UNPAID', 'partially_paid', 'PARTIALLY_PAID'] } });

    const all = await repo.findAll();
    expect(all.map(i => [i.tenantId, i.customerId])).toEqual([['', ''], ['t-job', 'c-job']]);
    expect(prisma.invoice.findMany.mock.calls[1][0].where).toEqual({});
  });

  it('quote repository scopes by tenant only when given and falls back when the customer is missing', async () => {
    const row = { id: 'q-1', customerId: 'c-1', propertyId: 'p-1', totalAmount: '10', status: 'sent', createdAt: null, customer: null };
    const prisma: any = { quote: { findFirst: jest.fn().mockResolvedValueOnce(row).mockResolvedValueOnce(null), findMany: jest.fn().mockResolvedValue([row]) } };
    const repo = new PrismaQuoteRepository(prisma);

    expect(await repo.findById('q-1')).toMatchObject({ tenantId: '' });
    expect(prisma.quote.findFirst.mock.calls[0][0].where).toEqual({ id: 'q-1' });
    expect(await repo.findById('q-x', 't-1')).toBeNull();
    expect(prisma.quote.findFirst.mock.calls[1][0].where).toEqual({ id: 'q-x', customer: { user: { tenantId: 't-1' } } });

    expect((await repo.findAll())[0]).toMatchObject({ tenantId: '' });
    expect(prisma.quote.findMany.mock.calls[0][0].where).toEqual({});
    expect((await repo.findAll('t-2'))[0]).toMatchObject({ tenantId: 't-2' });
  });

  it('customer repository maps every optional field and tolerates malformed contact data', async () => {
    const full = {
      id: 'c-1', name: 'Pat', userId: 'u-1', createdAt: new Date('2026-01-01'),
      user: { tenantId: 't-1', email: 'pat@example.com' },
      phones: [{ phoneNumber: '+18015550100' }],
      properties: [{ id: 'p-1', customerId: 'c-1', address: '1 Main', city: 'Lehi', state: 'UT', zipCode: '84043' }, { id: 'p-2', customerId: 'c-1', address: '2 Side' }],
      NotificationPreference: { smsEnabled: false, emailEnabled: null, voiceEnabled: true, pushEnabled: null, quietHoursStart: '21:00', quietHoursEnd: '07:00', optOutTimestamp: new Date('2026-02-01') },
      healthScore: [{ score: '72', factors: { visits: 3 }, calculatedAt: new Date('2026-03-01') }],
    };
    const viaEmailTable = { id: 'c-2', name: 'Sam', userId: 'u-2', createdAt: null, user: null, emails: [{ emailAddress: 'sam@example.com' }], phones: [], properties: null, NotificationPreference: { smsEnabled: null, emailEnabled: false, voiceEnabled: null, pushEnabled: true }, healthScore: [] };
    const malformed = { id: 'c-3', name: 'Lee', userId: 'u-3', user: { email: 'not-an-email' }, phones: [{ phoneNumber: 'abc' }], emails: [] };
    const badEmailTable = { id: 'c-4', name: 'Kim', userId: 'u-4', emails: [{ emailAddress: 'nope' }], phones: [{}] };
    const prisma: any = {
      customer: {
        findFirst: jest.fn().mockResolvedValueOnce(full).mockResolvedValueOnce(null),
        findMany: jest.fn().mockResolvedValueOnce([viaEmailTable, malformed, badEmailTable]).mockResolvedValueOnce([]),
      },
    };
    const repo = new PrismaCustomerRepository(prisma);

    const customer = await repo.findById('c-1', 't-1');
    expect(prisma.customer.findFirst.mock.calls[0][0].where).toEqual({ id: 'c-1', user: { tenantId: 't-1' } });
    expect(customer).toMatchObject({ tenantId: 't-1', name: 'Pat' });
    expect(customer?.email?.toString()).toContain('pat@example.com');
    expect(customer?.phone).toBeDefined();
    expect(customer?.properties).toHaveLength(2);
    expect(customer?.preferences).toMatchObject({ smsEnabled: false, emailEnabled: true, voiceEnabled: true, pushEnabled: false });
    expect(customer?.healthScore?.score).toBe(72);
    expect(await repo.findById('missing')).toBeNull();
    expect(prisma.customer.findFirst.mock.calls[1][0].where).toEqual({ id: 'missing' });

    const [sam, lee, kim] = await repo.findAll('t-9');
    expect(sam).toMatchObject({ tenantId: 't-9' });
    expect(sam.email?.toString()).toContain('sam@example.com');
    expect(sam.preferences).toMatchObject({ smsEnabled: true, emailEnabled: false, voiceEnabled: false, pushEnabled: true });
    expect(sam.healthScore).toBeUndefined();
    expect(lee.email).toBeUndefined();
    expect(lee.phone).toBeUndefined();
    expect(kim.email).toBeUndefined();
    expect(kim.phone).toBeUndefined();
    expect(await repo.findAll()).toEqual([]);
    expect(prisma.customer.findMany.mock.calls[1][0].where).toEqual({});
  });

  it('customer save writes preferences without quiet hours and skips a missing health score', async () => {
    const prisma: any = { customer: { update: jest.fn() }, notificationPreference: { upsert: jest.fn() }, customerHealthScore: { create: jest.fn() } };
    const repo = new PrismaCustomerRepository(prisma);
    const plain = new Customer({ id: 'c-1', tenantId: 't-1', name: 'Pat', userId: 'u-1', preferences: new CommunicationPreferences({ smsEnabled: true, emailEnabled: true, voiceEnabled: false, pushEnabled: false }) } as any);
    await repo.save(plain);
    const args = prisma.notificationPreference.upsert.mock.calls[0][0];
    expect(args.update).toMatchObject({ quietHoursStart: undefined, quietHoursEnd: undefined, optOutTimestamp: null });
    expect(prisma.customerHealthScore.create).not.toHaveBeenCalled();

    const scored = new Customer({ id: 'c-1', tenantId: 't-1', name: 'Pat', userId: 'u-1', preferences: new CommunicationPreferences({ smsEnabled: true, emailEnabled: true, voiceEnabled: false, pushEnabled: false, quietHoursStart: '21:00', quietHoursEnd: '07:00' }), healthScore: new HealthScore(50, {} as any) } as any);
    await repo.save(scored);
    expect(prisma.notificationPreference.upsert.mock.calls[1][0].create.quietHoursStart).toBeInstanceOf(Date);
    expect(prisma.customerHealthScore.create).toHaveBeenCalledTimes(1);
  });
});
