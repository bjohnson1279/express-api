import Fastify from 'fastify';
import { afterResponseWork, releaseRequests, trackRequests } from '../src/shared/afterResponse';
import eventRoutes from '../src/domains/comms/eventRoutes';

jest.mock('../src/shared/auth/session', () => ({ authenticate: jest.fn() }));

// serverlessDualMode.test.ts mocks the adapter; this one runs the real adapter on a real app.
const written: string[] = [];
let writeDelay = 20;
const mockStart = jest.fn(async (..._args: any[]) => {
  const app = Fastify();
  trackRequests(app);
  app.addHook('onResponse', async req => {
    await new Promise(resolve => setTimeout(resolve, writeDelay));
    written.push(req.url);
  });
  releaseRequests(app);
  app.get('/health', async () => ({ status: 'ok' }));
  await app.register(eventRoutes, { prefix: '/api/events' });
  await app.ready();
  return app;
});
jest.mock('../src/index', () => ({ startFastify: (...args: any[]) => mockStart(...args) }));

import { handler, resetLambdaHandlerForTest } from '../src/lambda';

const event = (rawPath: string) => ({
  version: '2.0', rawPath, headers: {}, requestContext: { http: { method: 'GET', sourceIp: '192.0.2.1' } },
});

describe('HTTP Lambda handler on a real Fastify app', () => {
  const mode = process.env.RUNTIME_MODE;
  beforeEach(() => { written.length = 0; writeDelay = 20; resetLambdaHandlerForTest(); });
  afterAll(() => { if (mode === undefined) delete process.env.RUNTIME_MODE; else process.env.RUNTIME_MODE = mode; });

  it('serves requests, and finishes the after-response writes before returning', async () => {
    const response = await handler(event('/health'), {});
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ status: 'ok' });
    expect(written).toEqual(['/health']);
  });

  it('answers the event stream with 204 instead of holding it open', async () => {
    process.env.RUNTIME_MODE = 'lambda';
    expect((await handler(event('/api/events'), {})).statusCode).toBe(204);
  });

  it('gives up on a write that hangs, and does not wait for it again', async () => {
    const app = await mockStart();
    writeDelay = 300;
    await app.inject('/health');
    const started = Date.now();
    await afterResponseWork(10);
    await afterResponseWork(5_000);
    expect(Date.now() - started).toBeLessThan(250);
    await app.close();
  });
});
