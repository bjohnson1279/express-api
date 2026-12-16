import { FastifyPluginAsync } from 'fastify';
import { callbackActor, CallbackError, phase9Command } from './phase9Service';

function makePlugin(
  rpc: 'fleet_api' | 'triage_api' | 'voip_api' | 'offline_sync_api',
  defs: Array<['GET' | 'POST', string, string]>
): FastifyPluginAsync {
  return async app => {
    for (const [method, url, action] of defs) {
      app.route({
        method,
        url,
        bodyLimit: 200000,
        handler: async (req, reply) => {
          reply.header('Cache-Control', 'no-store');
          try {
            return await phase9Command(rpc, callbackActor(req.headers.authorization), action, {
              ...(method === 'GET' ? (req.query as object) : (req.body as object)),
              ...(req.params as object),
            });
          } catch (error) {
            const e = error instanceof CallbackError ? error : new CallbackError(500, 'Request failed');
            return reply.code(e.status).send({ error: e.message });
          }
        },
      });
    }
  };
}

export const fleetRoutes = makePlugin('fleet_api', [
  ['GET', '/vehicles', 'list_vehicles'],
  ['POST', '/vehicles', 'create_vehicle'],
  ['GET', '/maintenance', 'list_maintenance'],
  ['POST', '/vehicles/:id/maintenance', 'log_maintenance'],
  ['POST', '/vehicles/:id/telematics', 'ingest_telematics'],
  ['GET', '/dashboard', 'dashboard'],
]);

export const triageRoutes = makePlugin('triage_api', [
  ['GET', '/articles', 'list_articles'],
  ['POST', '/articles', 'upsert_article'],
  ['POST', '/message', 'triage'],
  ['POST', '/sessions/:id/handoff', 'handoff_to_csr'],
  ['GET', '/sessions', 'list_sessions'],
]);

export const voipRoutes = makePlugin('voip_api', [
  ['GET', '/config', 'dialer_config'],
  ['POST', '/calls', 'initiate_call'],
  ['POST', '/calls/:id/complete', 'complete_call'],
  ['GET', '/calls', 'list_calls'],
]);

export const offlineSyncRoutes = makePlugin('offline_sync_api', [
  ['GET', '/map-packs', 'list_map_packs'],
  ['POST', '/map-packs', 'upsert_map_pack'],
  ['POST', '/route-bundle', 'prepare_route_bundle'],
  ['GET', '/route-bundle', 'get_route_bundle'],
  ['POST', '/events', 'sync_events'],
]);
