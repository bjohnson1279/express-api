import { FastifyPluginAsync } from 'fastify';
import { callbackActor, CallbackError, safetyCommand } from './safetyService';

const routes: FastifyPluginAsync = async app => {
  const route = (method: 'GET' | 'POST', url: string, action: string) =>
    app.route({
      method,
      url,
      bodyLimit: 200000,
      handler: async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        try {
          return await safetyCommand(callbackActor(req.headers.authorization), action, {
            ...(method === 'GET' ? (req.query as object) : (req.body as object)),
            ...(req.params as object),
          });
        } catch (error) {
          const e = error instanceof CallbackError ? error : new CallbackError(500, 'Safety checklist request failed');
          return reply.code(e.status).send({ error: e.message });
        }
      },
    });

  route('GET', '/checklists', 'list_checklists');
  route('POST', '/checklists', 'create_checklist');
  route('POST', '/checklists/:id/retire', 'retire_checklist');
  route('GET', '/logs', 'list_logs');
  route('GET', '/jobs/:job_id/logs', 'list_logs');
  route('POST', '/jobs/:job_id/verify', 'verify');
  route('GET', '/jobs/:job_id/gate', 'job_gate');
  route('GET', '/compliance-dashboard', 'compliance_dashboard');
};

export default routes;
