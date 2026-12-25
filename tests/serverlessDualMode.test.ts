import os from 'os';
import path from 'path';
import { Readable } from 'stream';

const mockFastifyProxy = jest.fn(async (event: any) => ({
  statusCode: 200,
  body: JSON.stringify({ ok: true, path: event.rawPath || event.path }),
}));

jest.mock('@fastify/aws-lambda', () => jest.fn(() => mockFastifyProxy));

const mockStartFastify = jest.fn(async (..._args: any[]) => ({ fakeApp: true }));
jest.mock('../src/index', () => ({
  startFastify: (...args: any[]) => mockStartFastify(...args),
}));

const mockCronFns = {
  processNotificationQueue: jest.fn(async () => 'notif-ok'),
  queueVisitReminders: jest.fn(async () => ({ queued: 3 })),
  runHealthScoreCalculation: jest.fn(async () => 'health-ok'),
  runJobGeneration: jest.fn(async () => 'jobs-ok'),
  processAutoCharges: jest.fn(async () => ({ processed: 1 })),
  runLowStockInventory: jest.fn(async () => 'inv-ok'),
  runAutomatedFollowups: jest.fn(async () => 'follow-ok'),
};

jest.mock('../src/domains/comms/NotificationCron', () => ({
  processNotificationQueue: () => mockCronFns.processNotificationQueue(),
}));
jest.mock('../src/domains/comms/PreVisitNotificationCron', () => ({
  queueVisitReminders: () => mockCronFns.queueVisitReminders(),
}));
jest.mock('../src/domains/crm/HealthScoreCron', () => ({
  runHealthScoreCalculation: () => mockCronFns.runHealthScoreCalculation(),
}));
jest.mock('../src/domains/dispatch/JobGenerationCron', () => ({
  runJobGeneration: () => mockCronFns.runJobGeneration(),
}));
jest.mock('../src/domains/billing/autoCharge', () => ({
  processAutoCharges: () => mockCronFns.processAutoCharges(),
}));
jest.mock('../src/domains/dispatch/InventoryCron', () => ({
  runLowStockInventory: () => mockCronFns.runLowStockInventory(),
}));
jest.mock('../src/domains/sales/FollowUpCron', () => ({
  runAutomatedFollowups: () => mockCronFns.runAutomatedFollowups(),
}));

const mockAuthenticate = jest.fn();
jest.mock('../src/shared/auth/session', () => ({
  authenticate: (...args: any[]) => mockAuthenticate(...args),
}));

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(async (_client: any, cmd: any) => `https://signed.example.test/${cmd.input.Key}`),
}));

import { getPoolOptions } from '../src/shared/database';
import { handler as httpLambdaHandler, resetLambdaHandlerForTest } from '../src/lambda';
import { handler as workerLambdaHandler, resetWorkerStateForTest } from '../src/workerLambda';
import { LocalDiskStorage, S3Storage, getStorageAdapter, resetStorageAdapterForTest } from '../src/shared/storage';
import { eventBus } from '../src/domains/comms/eventBus';
import { handler as wsLambdaHandler } from '../src/wsLambda';

describe('Express Dual-Mode Serverless (Docker + AWS Lambda)', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...origEnv };
    resetLambdaHandlerForTest();
    resetWorkerStateForTest();
    resetStorageAdapterForTest();
  });

  afterAll(() => {
    process.env = origEnv;
  });

  it('adapts PostgreSQL pool sizing for server vs lambda mode', () => {
    delete process.env.RUNTIME_MODE;
    delete process.env.DB_POOL_MAX;
    expect(getPoolOptions().max).toBe(10);

    process.env.RUNTIME_MODE = 'lambda';
    expect(getPoolOptions().max).toBe(2);

    process.env.DB_POOL_MAX = '4';
    expect(getPoolOptions().max).toBe(4);
  });

  it('HTTP Lambda handler initializes Fastify once with listen:false and reuses proxy across invocations', async () => {
    const ctx: any = { callbackWaitsForEmptyEventLoop: true };
    const r1 = await httpLambdaHandler({ rawPath: '/health' }, ctx);
    const r2 = await httpLambdaHandler({ rawPath: '/api/v1/jobs' }, ctx);

    expect(ctx.callbackWaitsForEmptyEventLoop).toBe(false);
    expect(mockStartFastify).toHaveBeenCalledTimes(1);
    expect(mockStartFastify).toHaveBeenCalledWith({ listen: false });
    expect(process.env.ENABLE_BACKGROUND_JOBS).toBe('false');
    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
  });

  it('Worker Lambda handler dispatches all 7 EventBridge scheduled jobs and rejects unknown jobs', async () => {
    const jobs = [
      'notifications',
      'pre_visit_notifications',
      'health_scores',
      'job_generation',
      'auto_charge',
      'inventory_low_stock',
      'automated_followups',
    ] as const;

    for (const job of jobs) {
      const res = await workerLambdaHandler({ job });
      expect(res.ok).toBe(true);
      expect(res.job).toBe(job);
    }

    expect(mockCronFns.processNotificationQueue).toHaveBeenCalledTimes(1);
    expect(mockCronFns.queueVisitReminders).toHaveBeenCalledTimes(1);
    expect(mockCronFns.runHealthScoreCalculation).toHaveBeenCalledTimes(1);
    expect(mockCronFns.runJobGeneration).toHaveBeenCalledTimes(1);
    expect(mockCronFns.processAutoCharges).toHaveBeenCalledTimes(1);
    expect(mockCronFns.runLowStockInventory).toHaveBeenCalledTimes(1);
    expect(mockCronFns.runAutomatedFollowups).toHaveBeenCalledTimes(1);

    await expect(workerLambdaHandler({ job: 'nonexistent' })).rejects.toThrow(/Unknown worker job/);
  });

  it('LocalDiskStorage round-trips objects safely and blocks path traversal', async () => {
    const tmpDir = path.join(os.tmpdir(), `crm-storage-test-${Date.now()}`);
    const storage = new LocalDiskStorage(tmpDir);

    const saved = await storage.putObject('agreements/test.pdf', Buffer.from('%PDF-1.4'));
    expect(saved).toContain('test.pdf');
    expect(await storage.getSignedDownloadUrl('agreements/test.pdf')).toBe('/uploads/agreements/test.pdf');

    const stream = await storage.getObjectStream('agreements/test.pdf');
    expect(stream).not.toBeNull();
    await new Promise<void>((resolve, reject) => {
      stream!.on('end', resolve);
      stream!.on('error', reject);
      stream!.resume();
    });

    await storage.deleteObject('agreements/test.pdf');
    expect(await storage.getObjectStream('agreements/test.pdf')).toBeNull();
    await expect(storage.putObject('../escape.txt', Buffer.from('bad'))).rejects.toThrow(/Invalid storage key/);
  });

  it('S3Storage uploads, downloads, deletes, and signs URLs via AWS SDK client', async () => {
    const send = jest.fn(async (cmd: any) => {
      if (cmd.constructor.name === 'GetObjectCommand') {
        return { Body: Readable.from(Buffer.from('pdf-bytes')) };
      }
      return {};
    });
    const s3 = new S3Storage({ bucket: 'crm-docs', prefix: 'prod', client: { send } as any });

    const uri = await s3.putObject('agreements/a1.pdf', Buffer.from('pdf-bytes'), 'application/pdf');
    expect(uri).toBe('s3://crm-docs/prod/agreements/a1.pdf');

    const stream = await s3.getObjectStream(uri);
    expect(stream).not.toBeNull();

    const dlUrl = await s3.getSignedDownloadUrl('agreements/a1.pdf');
    expect(dlUrl).toContain('prod/agreements/a1.pdf');

    const upUrl = await s3.getSignedUploadUrl('photos/p1.jpg', 'image/jpeg');
    expect(upUrl).toContain('prod/photos/p1.jpg');

    await s3.deleteObject(uri);
    expect(send).toHaveBeenCalledTimes(3);

    process.env.STORAGE_DRIVER = 'local';
    expect(getStorageAdapter().driver).toBe('local');
  });

  it('EventBus broadcasts via memory SSE in server mode and API Gateway WebSockets with 410 pruning in Lambda mode', async () => {
    // 1. Server mode (memory SSE)
    process.env.EVENT_BUS_DRIVER = 'memory';
    const writes: string[] = [];
    const fakeReply: any = { raw: { write: (s: string) => writes.push(s) } };
    eventBus.subscribe(fakeReply, 't-1');
    eventBus.broadcast('JOB_UPDATED', { id: 'j1' }, 't-1');
    expect(writes.length).toBe(1);
    expect(writes[0]).toContain('JOB_UPDATED');
    eventBus.unsubscribe(fakeReply);

    // 2. Lambda mode (apigw-ws)
    process.env.EVENT_BUS_DRIVER = 'apigw-ws';
    process.env.WS_CONNECTIONS_TABLE = 'ws-connections';
    process.env.WS_API_ENDPOINT = 'https://ws.example.test/prod';

    const dynamoSend = jest.fn(async (cmd: any) => {
      if (cmd.constructor.name === 'QueryCommand') {
        return { Items: [{ connectionId: { S: 'conn-ok' } }, { connectionId: { S: 'conn-gone' } }] };
      }
      return {};
    });
    const apiGwSend = jest.fn(async (cmd: any) => {
      if (cmd.input.ConnectionId === 'conn-gone') {
        throw Object.assign(new Error('Gone'), { name: 'GoneException', $metadata: { httpStatusCode: 410 } });
      }
      return {};
    });

    eventBus.configureForTest({ dynamoClient: { send: dynamoSend } as any, apiGwClient: { send: apiGwSend } as any });
    await eventBus.broadcast('DISPATCH_ALERT', { jobId: 'j2' }, 't-1');

    expect(apiGwSend).toHaveBeenCalledTimes(2);
    // Query + DeleteItem for stale 410 connection
    expect(dynamoSend).toHaveBeenCalledTimes(2);

    // 3. WebSocket $connect & $disconnect Lambda handler
    mockAuthenticate.mockResolvedValueOnce({ id: 'u-1', tenantId: 't-1' });
    const connRes = await wsLambdaHandler({
      requestContext: { routeKey: '$connect', connectionId: 'conn-new' },
      queryStringParameters: { token: 'jwt-abc' },
    });
    expect(connRes.statusCode).toBe(200);

    mockAuthenticate.mockRejectedValueOnce(new Error('Invalid'));
    const badConn = await wsLambdaHandler({
      requestContext: { routeKey: '$connect', connectionId: 'conn-bad' },
    });
    expect(badConn.statusCode).toBe(401);

    const discRes = await wsLambdaHandler({
      requestContext: { routeKey: '$disconnect', connectionId: 'conn-new' },
      queryStringParameters: { tenantId: 't-1' },
    });
    expect(discRes.statusCode).toBe(200);

    // Edge cases for wsLambda, eventBus, workerLambda, lambda, and storage
    expect((await wsLambdaHandler({ requestContext: {} })).statusCode).toBe(400);
    expect((await wsLambdaHandler({ requestContext: { routeKey: '$default', connectionId: 'c1' } })).statusCode).toBe(200);
    expect((await wsLambdaHandler({ requestContext: { routeKey: '$disconnect', connectionId: 'c1' } })).statusCode).toBe(200);

    // Non-410 error in WebSocket broadcast + missing table/endpoint guards + unattributed broadcast
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const errApiGw = jest.fn(async () => {
      throw Object.assign(new Error('Throttle'), { $metadata: { httpStatusCode: 429 } });
    });
    eventBus.configureForTest({ dynamoClient: { send: dynamoSend } as any, apiGwClient: { send: errApiGw } as any });
    await eventBus.broadcast('TEST', { a: 1 }, 't-1');
    expect(consoleSpy).toHaveBeenCalled();
    eventBus.broadcast('IGNORED', { a: 1 }, undefined);
    consoleSpy.mockRestore();

    delete process.env.WS_CONNECTIONS_TABLE;
    await expect(eventBus.registerWebSocketConnection('c1', 't1')).rejects.toThrow(/WS_CONNECTIONS_TABLE/);
    await eventBus.unregisterWebSocketConnection('c1', 't1');
    await eventBus.broadcast('NO_TABLE', {}, 't1');

    delete process.env.WS_API_ENDPOINT;
    eventBus.configureForTest({ dynamoClient: undefined, apiGwClient: undefined });
    process.env.WS_CONNECTIONS_TABLE = 'ws-connections';
    expect(() => (eventBus as any).getApiGw()).toThrow(/WS_API_ENDPOINT/);

    // workerLambda with EventBridge detail.job and context
    const detailRes = await workerLambdaHandler(
      { detail: { job: 'notifications' } },
      { callbackWaitsForEmptyEventLoop: true }
    );
    expect(detailRes.ok).toBe(true);
    await expect(httpLambdaHandler({ rawPath: '/health' }, null)).resolves.toMatchObject({ statusCode: 200 });
  });

  it('covers S3Storage and LocalDiskStorage edge branches and error paths', async () => {
    expect(() => new S3Storage({ bucket: '' })).toThrow(/STORAGE_S3_BUCKET/);

    const tmpDir = path.join(os.tmpdir(), `crm-edge-${Date.now()}`);
    const local = new LocalDiskStorage(tmpDir);
    expect(await local.getSignedUploadUrl()).toBeNull();
    await local.deleteObject('missing-file.txt');

    const send = jest.fn(async (cmd: any) => {
      const name = cmd.constructor.name;
      if (name === 'GetObjectCommand') {
        if (cmd.input.Key.includes('empty')) return { Body: undefined };
        if (cmd.input.Key.includes('bytes')) return { Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } };
        if (cmd.input.Key.includes('missing')) throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' });
        throw new Error('AccessDenied');
      }
      return {};
    });

    const s3 = new S3Storage({ bucket: 'b', client: { send } as any });
    expect(await s3.getObjectStream('empty.pdf')).toBeNull();
    expect(await s3.getObjectStream('bytes.pdf')).not.toBeNull();
    expect(await s3.getObjectStream('missing.pdf')).toBeNull();
    await expect(s3.getObjectStream('denied.pdf')).rejects.toThrow('AccessDenied');
    expect(await s3.getSignedDownloadUrl('s3://b/doc.pdf')).toContain('doc.pdf');
    await s3.deleteObject('plain.pdf');

    process.env.STORAGE_DRIVER = 's3';
    process.env.STORAGE_S3_BUCKET = 'b';
    resetStorageAdapterForTest();
    expect(getStorageAdapter().driver).toBe('s3');
    expect(getStorageAdapter().driver).toBe('s3'); // cached
  });

  it('exercises S3 branches in multipartUpload and AgreementController', async () => {
    const { saveMultipartUpload } = await import('../src/shared/multipartUpload');
    const { downloadAgreement } = await import('../src/domains/sales/AgreementController');
    const storageMod = await import('../src/shared/storage');

    const fakeAdapter: any = {
      driver: 's3',
      putObject: jest.fn(async (k: string) => `s3://b/${k}`),
      getObjectStream: jest.fn(async (k: string) => (k.includes('00000000') ? null : Readable.from(Buffer.from('%PDF')))),
      deleteObject: jest.fn(async () => {}),
    };
    process.env.STORAGE_DRIVER = 's3';
    const spy = jest.spyOn(storageMod, 'getStorageAdapter').mockReturnValue(fakeAdapter);

    // 1. multipartUpload in S3 mode
    const fakeReq: any = {
      parts: async function* () {
        yield { type: 'field', fieldname: 'caption', value: 'Front yard' };
        yield {
          type: 'file',
          fieldname: 'photo',
          filename: 'yard.jpg',
          mimetype: 'image/jpeg',
          toBuffer: async () => Buffer.from('img'),
        };
      },
    };
    const uploaded = await saveMultipartUpload(fakeReq, 'photo', path.join(process.cwd(), 'uploads/photos'));
    expect(uploaded.filepath).toContain('s3://b/photos/');
    expect(uploaded.fields.caption).toBe('Front yard');

    // 2. AgreementController.downloadAgreement in S3 mode (hit + 404 miss)
    const mkReply = () => {
      const r: any = { status: jest.fn(), type: jest.fn(), header: jest.fn(), send: jest.fn() };
      r.status.mockReturnValue(r);
      r.type.mockReturnValue(r);
      r.header.mockReturnValue(r);
      return r;
    };
    const hitReply = mkReply();
    await downloadAgreement({ params: { id: '11111111-1111-1111-1111-111111111111' } } as any, hitReply);
    expect(hitReply.type).toHaveBeenCalledWith('application/pdf');
    expect(hitReply.send).toHaveBeenCalled();

    const missReply = mkReply();
    await downloadAgreement({ params: { id: '00000000-0000-0000-0000-000000000000' } } as any, missReply);
    expect(missReply.status).toHaveBeenCalledWith(404);

    spy.mockRestore();
  });
});
