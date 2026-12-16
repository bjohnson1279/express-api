import { FastifyPluginAsync } from 'fastify';
import { callbackActor, CallbackError, visitCalendarCommand } from './visitCalendarService';

const routes: FastifyPluginAsync = async app => {
  const route = (method: 'GET' | 'PUT', url: string, action: string) =>
    app.route({
      method,
      url,
      handler: async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        try {
          return await visitCalendarCommand(callbackActor(req.headers.authorization), action, {
            ...((method === 'GET' ? req.query : req.body) as object),
          });
        } catch (error) {
          const e = error instanceof CallbackError ? error : new CallbackError(500, 'Visit calendar request failed');
          return reply.code(e.status).send({ error: e.message });
        }
      },
    });

  route('GET', '/projected', 'projected');
  route('GET', '/settings', 'settings');
  route('PUT', '/settings', 'save_settings');
};

export default routes;
