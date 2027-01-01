import awsLambdaFastify from '@fastify/aws-lambda';
import { startFastify } from './index';
import { afterResponseWork } from './shared/afterResponse';

type LambdaProxy = (event: any, context: any) => Promise<any>;

let proxyPromise: Promise<LambdaProxy> | null = null;

async function getProxy(): Promise<LambdaProxy> {
  if (!proxyPromise) {
    process.env.RUNTIME_MODE ||= 'lambda';
    process.env.ENABLE_BACKGROUND_JOBS ||= 'false';
    proxyPromise = startFastify({ listen: false }).then((app) =>
      awsLambdaFastify(app, {
        binaryMimeTypes: ['application/pdf', 'application/octet-stream', 'image/*'],
        callbackWaitsForEmptyEventLoop: false,
        // startFastify returns a started app, and decorating one throws. Nothing reads req.awsLambda.
        decorateRequest: false,
      })
    );
  }
  return proxyPromise;
}

export async function handler(event: any, context: any) {
  if (context && typeof context === 'object') {
    context.callbackWaitsForEmptyEventLoop = false;
  }
  const proxy = await getProxy();
  const response = await proxy(event, context);
  await afterResponseWork();
  return response;
}

export function resetLambdaHandlerForTest() {
  proxyPromise = null;
}
