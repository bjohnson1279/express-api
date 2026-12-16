import { FastifyPluginAsync } from 'fastify';
import { callbackActor, CallbackError, inventoryScanCommand } from './inventoryScanService';

const routes: FastifyPluginAsync = async app => {
  const route = (method: 'GET' | 'POST', url: string, action: string) =>
    app.route({
      method,
      url,
      bodyLimit: 200000,
      handler: async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        try {
          return await inventoryScanCommand(callbackActor(req.headers.authorization), action, {
            ...(method === 'GET' ? (req.query as object) : (req.body as object)),
            ...(req.params as object),
          });
        } catch (error) {
          const e = error instanceof CallbackError ? error : new CallbackError(500, 'Inventory scan request failed');
          return reply.code(e.status).send({ error: e.message });
        }
      },
    });

  route('POST', '/items/:id/barcode', 'assign_barcode');
  route('GET', '/lookup', 'lookup_barcode');
  route('POST', '/consume', 'scan_consume');
  route('GET', '/history', 'list_scans');
};

export default routes;
