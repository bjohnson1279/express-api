import { FastifyPluginAsync } from 'fastify';
import { callbackActor, CallbackError, safetyCommand } from './safetyService';

// PPE photos are data URLs of up to 2 MB, so submissions get a larger body limit.
export const SAFETY_BODY_LIMIT = 2600000;

const routes: FastifyPluginAsync = async app => {
  const route = (method: 'GET' | 'POST', url: string, action: string) =>
    app.route({
      method,
      url,
      bodyLimit: SAFETY_BODY_LIMIT,
      handler: async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        try {
          return await safetyCommand(callbackActor(req.headers.authorization), action, {
            ...(method === 'GET' ? (req.query as object) : (req.body as object)),
            ...(req.params as object),
          });
        } catch (error) {
          const e = error instanceof CallbackError ? error : new CallbackError(500, 'Safety request failed');
          return reply.code(e.status).send({ error: e.message });
        }
      },
    });

  route('GET', '/checklists', 'checklists');
  route('POST', '/checklists', 'save_checklist');
  route('POST', '/checklists/:id', 'save_checklist');
  route('GET', '/jobs/:job_id/requirements', 'requirements');
  route('POST', '/jobs/:job_id/logs', 'submit');
  route('GET', '/logs', 'logs');
  route('GET', '/logs/:id', 'log');
  route('GET', '/summary', 'summary');
};

export default routes;
