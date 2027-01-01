import { FastifyInstance, FastifyRequest } from 'fastify';

// The audit log and usage metering are written in onResponse hooks, after the
// reply has gone out. A server simply carries on, but Lambda freezes the process
// as soon as the handler returns, which can delay or lose those writes. The
// Lambda handler waits for them here; server mode never does.
const pending = new Map<FastifyRequest, { done: Promise<void>; finish: () => void }>();

/** Call before the app's own onRequest hooks. */
export function trackRequests(app: FastifyInstance) {
  app.addHook('onRequest', async req => {
    let finish!: () => void;
    const done = new Promise<void>(resolve => { finish = resolve; });
    pending.set(req, { done, finish });
  });
}

/** Call after the app's own onResponse hooks: they run in order, so this one runs last. */
export function releaseRequests(app: FastifyInstance) {
  app.addHook('onResponse', async req => {
    pending.get(req)?.finish();
    pending.delete(req);
  });
}

/** Resolves once every after-response write has finished, or after the limit. */
export async function afterResponseWork(limitMs = 5_000) {
  if (!pending.size) return;
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<void>(resolve => { timer = setTimeout(resolve, limitMs); });
  await Promise.race([Promise.all([...pending.values()].map(entry => entry.done)), limit]);
  clearTimeout(timer);
  // A request that never finished must not slow down every later one.
  pending.clear();
}
