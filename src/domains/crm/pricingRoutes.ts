import { FastifyPluginAsync } from 'fastify';
import { callbackActor, CallbackError, pricingCommand } from './pricingService';

const routes: FastifyPluginAsync = async app => {
  const route = (method: 'GET' | 'POST', url: string, action: string) =>
    app.route({
      method,
      url,
      bodyLimit: 200000,
      handler: async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        try {
          return await pricingCommand(callbackActor(req.headers.authorization), action, {
            ...(method === 'GET' ? (req.query as object) : (req.body as object)),
            ...(req.params as object),
          });
        } catch (error) {
          const e = error instanceof CallbackError ? error : new CallbackError(500, 'Pricing request failed');
          return reply.code(e.status).send({ error: e.message });
        }
      },
    });

  route('GET', '/rules', 'list_rules');
  route('POST', '/rules', 'upsert_rule');
  route('POST', '/recommend', 'recommend');
  route('GET', '/margin-analytics', 'margin_analytics');
};

export default routes;
