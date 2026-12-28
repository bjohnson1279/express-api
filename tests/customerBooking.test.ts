jest.mock('@prisma/client', () => {
  const client = { $queryRaw: jest.fn(), job: { create: jest.fn(), findMany: jest.fn() } };
  return { PrismaClient: jest.fn(() => client) };
});
import fastify from 'fastify';
import bookingRoutes from '../src/domains/dispatch/bookingRoutes';
import { getOpenDays } from '../src/domains/dispatch/customerBooking';
import { PrismaClient } from '@prisma/client';

const prisma = new (PrismaClient as any)();
const user = { id: 'user-1', tenantId: 'tenant-1', role: 'CUSTOMER', email: 'c@test' };
const app = fastify();
app.addHook('onRequest', async (req: any) => { req.user = user; });
app.register(bookingRoutes, { prefix: '/booking' });
// The values of the SQL template: action, tenant, actor, body, rules.
const sent = () => {
  const [, action, tenant, actor, body, rules] = prisma.$queryRaw.mock.calls[0];
  return { action, tenant, actor, body: JSON.parse(body), rules: JSON.parse(rules) };
};
const sqlFailure = (code: string, message: string) => ({ meta: { driverAdapterError: { cause: { originalCode: code, originalMessage: message } } } });

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  delete process.env.BOOKING_OPEN_DAYS;
  delete process.env.BOOKING_BLACKOUT_DATES;
  delete process.env.BOOKING_MIN_NOTICE_HOURS;
  jest.restoreAllMocks();
});
afterAll(() => app.close());

test('a customer sees the open times for a day, under the configured rules', async () => {
  process.env.BOOKING_OPEN_DAYS = '1, 6, 9, x';
  process.env.BOOKING_BLACKOUT_DATES = '2027-01-01';
  process.env.BOOKING_MIN_NOTICE_HOURS = '48';
  prisma.$queryRaw.mockResolvedValue([{ result: [{ time: '08:00', start: 's', available: true }] }]);
  const res = await app.inject('/booking/slots?date=2027-01-04');
  expect(res.statusCode).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.json()).toEqual([{ time: '08:00', start: 's', available: true }]);
  expect(sent()).toEqual({
    action: 'slots', tenant: 'tenant-1', actor: 'user-1', body: { date: '2027-01-04' },
    rules: { min_notice_hours: 48, blackout_dates: ['2027-01-01'], open_days: [1, 6] },
  });
});

test('a booking uses the signed-in identity and ignores ids and rules in the request', async () => {
  prisma.$queryRaw.mockResolvedValue([{ result: { id: 'j1', status: 'draft', scheduled_start: 's', auto_approved: false } }]);
  const res = await app.inject({ method: 'POST', url: '/booking', payload: {
    propertyId: 'p1', date: '2027-01-04', time: '08:00', notes: 'Ants',
    tenantId: 'other', customerId: 'other', status: 'scheduled', rules: { min_notice_hours: 0 },
  } });
  expect(res.statusCode).toBe(201);
  expect(res.json()).toEqual({ id: 'j1', status: 'draft', scheduledStart: 's', autoApproved: false });
  expect(sent()).toMatchObject({ action: 'create', tenant: 'tenant-1', actor: 'user-1', rules: { min_notice_hours: 24, open_days: [1, 2, 3, 4, 5] } });
  expect(sent().body).toEqual({ property_id: 'p1', date: '2027-01-04', time: '08:00', notes: 'Ants' });
  expect(prisma.job.create).not.toHaveBeenCalled();
});

test.each([['P0400', 400], ['P0403', 403], ['P0404', 404], ['P0409', 409]])('a refusal with %s answers %i and says why', async (code, status) => {
  prisma.$queryRaw.mockRejectedValue(sqlFailure(code as string, 'ERROR: That time is no longer available.'));
  const res = await app.inject({ method: 'POST', url: '/booking' });
  expect(res.statusCode).toBe(status);
  expect(res.json()).toEqual({ error: 'That time is no longer available.' });
});

test('an unexpected failure is logged and hides its details', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  prisma.$queryRaw.mockRejectedValueOnce(sqlFailure('42883', 'function booking_api does not exist'));
  const res = await app.inject('/booking/slots?date=2027-01-04');
  expect(res.statusCode).toBe(500);
  expect(res.json()).toEqual({ error: 'Booking failed' });
  expect(log).toHaveBeenCalled();
  prisma.$queryRaw.mockResolvedValueOnce([]);
  jest.spyOn(JSON, 'stringify').mockImplementationOnce(() => { throw new Error('unexpected'); });
  expect((await app.inject('/booking/slots?date=2027-01-04')).statusCode).toBe(500);
});

test('unusable open days fall back to Monday to Friday', () => {
  process.env.BOOKING_OPEN_DAYS = '0,8';
  expect(getOpenDays()).toEqual([1, 2, 3, 4, 5]);
});
