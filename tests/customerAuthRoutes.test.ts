import Fastify from 'fastify';
import jwt from 'jsonwebtoken';
import { createHash } from 'crypto';

const db = { user: { findUnique: jest.fn() }, $executeRaw: jest.fn(), $queryRaw: jest.fn() };
const sendEmail = jest.fn();
jest.mock('../src/shared/database', () => ({ authenticationClient: () => db }));
jest.mock('../src/domains/comms/NotificationService', () => ({ NotificationService: jest.fn(() => ({ sendEmail: (...a: any[]) => sendEmail(...a) })) }));
import customerAuthRoutes from '../src/shared/auth/customerAuthRoutes';

const customer = { id: '11111111-1111-4111-8111-111111111111', tenantId: '22222222-2222-4222-8222-222222222222', role: 'CUSTOMER', email: 'pat@example.com' };
const app = Fastify();
const post = (url: string, payload?: any) => app.inject({ method: 'POST', url, payload });
const env = { ...process.env };

beforeAll(async () => { await app.register(customerAuthRoutes); });
afterAll(async () => { process.env = env; await app.close(); });
beforeEach(() => {
  jest.resetAllMocks();
  process.env.JWT_SECRET = 'test-only-auth-secret';
  process.env.CUSTOMER_PORTAL_URL = 'https://portal.example.com/';
  db.$executeRaw.mockResolvedValue(1);
});

test('emails a customer a link and stores only its hash', async () => {
  db.user.findUnique.mockResolvedValue(customer);
  const response = await post('/request-link', { email: ' Pat@Example.com ' });
  expect(response.statusCode).toBe(202);
  expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'pat@example.com' } }));
  const [to, , text] = sendEmail.mock.calls[0];
  expect(to).toBe('pat@example.com');
  const token = /https:\/\/portal\.example\.com\/sign-in#token=([\w-]{43})\n/.exec(text)![1];
  const stored = db.$executeRaw.mock.calls[1].slice(1);
  expect(stored).toContain(createHash('sha256').update(token).digest('hex'));
  expect(stored).not.toContain(token);
  expect(response.body).not.toContain(token);
});

test('answers the same for unknown, staff, throttled and undeliverable addresses', async () => {
  db.user.findUnique.mockResolvedValue(customer);
  const expected = (await post('/request-link', { email: 'pat@example.com' })).body;
  sendEmail.mockClear();
  for (const user of [null, { ...customer, role: 'MANAGER' }]) {
    db.user.findUnique.mockResolvedValueOnce(user);
    const response = await post('/request-link', { email: 'x@example.com' });
    expect([response.statusCode, response.body]).toEqual([202, expected]);
  }
  db.$executeRaw.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
  expect((await post('/request-link', { email: 'pat@example.com' })).body).toBe(expected);
  expect(sendEmail).not.toHaveBeenCalled();
  sendEmail.mockRejectedValueOnce(new Error('smtp down'));
  expect((await post('/request-link', { email: 'pat@example.com' })).body).toBe(expected);
});

test('rejects bad input and missing configuration', async () => {
  for (const body of [undefined, {}, { email: 'nope' }, { email: 'a@b.c'.padEnd(300, 'c') }]) {
    expect((await post('/request-link', body)).statusCode).toBe(400);
  }
  delete process.env.CUSTOMER_PORTAL_URL;
  expect((await post('/request-link', { email: 'pat@example.com' })).statusCode).toBe(503);
  delete process.env.JWT_SECRET;
  expect((await post('/verify', { token: 'a'.repeat(43) })).statusCode).toBe(503);
});

test('a valid link gives a customer session', async () => {
  db.$queryRaw.mockResolvedValue([{ user_id: customer.id }]);
  db.user.findUnique.mockResolvedValue(customer);
  const response = await post('/verify', { token: 'a'.repeat(43) });
  expect(response.statusCode).toBe(200);
  const claims = jwt.verify(response.json().token, 'test-only-auth-secret') as jwt.JwtPayload;
  expect(claims).toMatchObject({ id: customer.id, tenantId: customer.tenantId, role: 'CUSTOMER' });
  expect(claims.exp! - claims.iat!).toBe(8 * 3600);
});

test('malformed, used, expired and non-customer links are refused', async () => {
  for (const body of [undefined, { token: 5 }, { token: 'short' }]) expect((await post('/verify', body)).statusCode).toBe(401);
  expect(db.$queryRaw).not.toHaveBeenCalled();
  db.$queryRaw.mockResolvedValueOnce([]);
  expect((await post('/verify', { token: 'a'.repeat(43) })).statusCode).toBe(401);
  db.$queryRaw.mockResolvedValue([{ user_id: customer.id }]);
  for (const user of [null, { ...customer, role: 'MANAGER' }]) {
    db.user.findUnique.mockResolvedValueOnce(user);
    expect((await post('/verify', { token: 'a'.repeat(43) })).statusCode).toBe(401);
  }
});
