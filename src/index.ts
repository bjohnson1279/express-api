import { databaseContext, verifyDatabaseRoles } from './shared/database';
import { requiredRoles } from './shared/auth/session';
import authRoutes from './shared/auth/authRoutes';
import customerAuthRoutes from './shared/auth/customerAuthRoutes';
import fastifyLib, { FastifyRequest, FastifyReply } from 'fastify';
import fastifyCors from '@fastify/cors';
import fastifyMultipart from '@fastify/multipart';
import fastifySwagger from '@fastify/swagger';
import dotenv from 'dotenv';
import path from 'path';

// Domain: Dispatch
import jobRoutes from './domains/dispatch/jobRoutes';
import technicianRoutes from './domains/dispatch/technicianRoutes';
import dispatchRoutes from './domains/dispatch/dispatchRoutes';
import routingRoutes from './domains/dispatch/routingRoutes';
import inventoryRoutes from './domains/dispatch/inventoryRoutes';
import bookingRoutes from './domains/dispatch/bookingRoutes';
import { startJobGenerationCron } from './domains/dispatch/JobGenerationCron';
import { startInventoryCron } from './domains/dispatch/InventoryCron';

// Domain: Billing
import financeRoutes from './domains/billing/financeRoutes';
import { stripeWebhook } from './domains/billing/webhookController';
import { startAutoChargeCron } from './domains/billing/autoCharge';

// Domain: CRM
import customerRoutes from './domains/crm/customerRoutes';
import contractRoutes from './domains/crm/contractRoutes';
import callbackRoutes from './domains/crm/callbackRoutes';
import inspectionRoutes from './domains/crm/inspectionRoutes';
import deviceRoutes from './domains/crm/deviceRoutes';
import recurringRoutes from './domains/crm/recurringRoutes';
import profitabilityRoutes from './domains/crm/profitabilityRoutes';
import commercialRoutes from './domains/crm/commercialRoutes';
import catalogRoutes from './domains/crm/catalogRoutes';
import playbookRoutes from './domains/crm/playbookRoutes';
import safetyRoutes from './domains/crm/safetyRoutes';
import inventoryScanRoutes from './domains/crm/inventoryScanRoutes';
import pricingRoutes from './domains/crm/pricingRoutes';
import { fleetRoutes, triageRoutes, voipRoutes, offlineSyncRoutes } from './domains/crm/phase9Routes';
import visitCalendarRoutes from './domains/crm/visitCalendarRoutes';
import propertyRoutes from './domains/crm/propertyRoutes';
import surveyRoutes from './domains/crm/surveyRoutes';
import { startHealthScoreCron } from './domains/crm/HealthScoreCron';

// Domain: Communications
import twilioRoutes from './domains/comms/twilioRoutes';
import unsubscribeRoutes from './domains/comms/unsubscribeRoutes';
import eventRoutes from './domains/comms/eventRoutes';
import chatRoutes from './domains/comms/chatRoutes';
import { startNotificationCron } from './domains/comms/NotificationCron';
import { startPreVisitNotificationCron } from './domains/comms/PreVisitNotificationCron';

// Domain: Sales
import canvassRoutes from './domains/sales/canvassRoutes';
import agreementRoutes from './domains/sales/agreementRoutes';
import marketingRoutes from './domains/sales/marketingRoutes';
import territoryRoutes from './domains/sales/territoryRoutes';
import { startFollowUpCron } from './domains/sales/FollowUpCron';

// Domain: HR
import hrRoutes from './domains/hr/hrRoutes';

// Domain: Analytics
import analyticsRoutes from './domains/analytics/analyticsRoutes';

// Shared
import { trackRequests, releaseRequests } from './shared/afterResponse';
import { verifyToken, requireRole } from './shared/middleware/authMiddleware';
import { apiLimiter } from './shared/middleware/rateLimiter';
import { usageMetering } from './shared/middleware/usageMetering';
import { auditMiddleware } from './shared/middleware/auditMiddleware';
import auditLogRoutes from './shared/auditLogRoutes';

dotenv.config();

const fastify = fastifyLib({ logger: true, trustProxy: true });
const port = process.env.PORT || 8000;

// Every route this server registers, so scripts/dump-routes.ts can check them
// against the shared OpenAPI contract (shared/contracts/openapi.yaml).
export const registeredRoutes: { method: string; url: string }[] = [];
fastify.addHook('onRoute', (route) => {
  for (const method of [route.method].flat()) registeredRoutes.push({ method: String(method), url: route.url });
});

export async function startFastify(options: { listen?: boolean } = { listen: true }) {
  await verifyDatabaseRoles();
  trackRequests(fastify);
  fastify.addHook('onRequest', (req, reply, done) => databaseContext.run({ jwt: req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined }, done));
  await fastify.register(fastifyCors,{exposedHeaders:['X-Page-Limit','X-Has-More','X-Next-Cursor']});
  await fastify.register(fastifyMultipart);
  await fastify.register(fastifySwagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Servicing CRM Express/Fastify API',
        description: 'OpenAPI 3.1 documentation for Servicing CRM operations',
        version: '1.0.0',
      },
    },
  });
  fastify.get('/api/docs/json', async () => fastify.swagger());
  fastify.get('/api/docs', async (_req: FastifyRequest, reply: FastifyReply) => {
    reply.type('text/html').send(`<!DOCTYPE html>
<html><head><title>Servicing CRM API Docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" /></head>
<body><div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>window.onload=()=>SwaggerUIBundle({url:'/api/docs/json',dom_id:'#swagger-ui'});</script>
</body></html>`);
  });
  
  // Apply rate limiting and usage metering globally to all API routes
  await fastify.register(apiLimiter);
  
  fastify.addHook('preSerialization', async (req, reply, payload) => JSON.parse(JSON.stringify(payload, (key, value) => ['password_hash','passwordHash'].includes(key) ? undefined : value)));
  fastify.addHook('onResponse', usageMetering);
  fastify.addHook('onResponse', auditMiddleware);
  releaseRequests(fastify);

  fastify.addHook('onRequest', async (req: any, reply) => {
    const route = req.url.split('?')[0].replace(/\/$/, '');
    if (
      req.method === 'OPTIONS' ||
      route === '/health' ||
      route === '/api/v1/health' ||
      route === '/api/v1/auth/login' ||
      route === '/api/v1/auth/customer/request-link' ||
      route === '/api/v1/auth/customer/verify' ||
      route === '/api/docs' ||
      route.startsWith('/api/docs/') ||
      route.startsWith('/api/webhooks/twilio') ||
      route === '/api/v1/public/unsubscribe' ||
      route === '/api/webhooks/stripe' ||
      route === '/api/v1/webhooks/stripe'
    ) return;
    await verifyToken(req, reply);
    if (reply.sent) return;
    const roles = requiredRoles(route);
    if (roles && !roles.includes(req.user.role)) return reply.code(403).send({ error: 'Insufficient permissions' });
  });
  fastify.register(authRoutes, { prefix: '/api/v1/auth' });
  fastify.register(customerAuthRoutes, { prefix: '/api/v1/auth/customer' });

  // === Dispatch Domain ===
  fastify.register(async (app) => {
    app.addHook('onRequest', verifyToken);
    app.register(jobRoutes, { prefix: '/jobs' });
    app.register(technicianRoutes, { prefix: '/technicians' });
    
    app.register(async (authApp) => {
      authApp.addHook('onRequest', requireRole(['SUPER_ADMIN', 'DISPATCHER', 'MANAGER']));
      authApp.register(dispatchRoutes, { prefix: '/dispatch' });
    });
    
    app.register(async (authApp) => {
      authApp.addHook('onRequest', requireRole(['SUPER_ADMIN', 'MANAGER']));
      authApp.register(inventoryRoutes, { prefix: '/inventory' });
    });
  }, { prefix: '/api/v1' });

  fastify.register(routingRoutes, { prefix: '/api/v1/routing' });
  fastify.register(bookingRoutes, { prefix: '/api/v1/booking' });

  // === Billing Domain ===
  fastify.register(async (app) => {
    app.addHook('onRequest', verifyToken);
    app.addHook('onRequest', requireRole(['SUPER_ADMIN', 'MANAGER']));
    app.register(financeRoutes, { prefix: '/finance' });
  }, { prefix: '/api/v1' });

  // === CRM Domain ===
  fastify.register(async (app) => {
    app.addHook('onRequest', verifyToken);
    app.register(customerRoutes, { prefix: '/customers' });
    app.register(contractRoutes, { prefix: '/contracts' });
  }, { prefix: '/api/v1' });
  
  fastify.register(propertyRoutes, { prefix: '/api/v1/properties' });
  fastify.register(callbackRoutes, { prefix: '/api/v1/callbacks' });
    fastify.register(inspectionRoutes, { prefix: '/api/v1/inspections' });
    fastify.register(deviceRoutes, { prefix: '/api/v1/devices' });
    fastify.register(recurringRoutes, { prefix: '/api/v1/recurring' });
    fastify.register(profitabilityRoutes, { prefix: '/api/v1/profitability' });
    fastify.register(commercialRoutes, { prefix: '/api/v1/commercial' });
    fastify.register(catalogRoutes, { prefix: '/api/v1/catalog' });
    fastify.register(playbookRoutes, { prefix: '/api/v1/playbooks' });
    fastify.register(safetyRoutes, { prefix: '/api/v1/safety' });
    fastify.register(inventoryScanRoutes, { prefix: '/api/v1/inventory-scan' });
    fastify.register(pricingRoutes, { prefix: '/api/v1/pricing' });
    fastify.register(fleetRoutes, { prefix: '/api/v1/fleet' });
    fastify.register(triageRoutes, { prefix: '/api/v1/triage' });
    fastify.register(voipRoutes, { prefix: '/api/v1/voip' });
    fastify.register(offlineSyncRoutes, { prefix: '/api/v1/offline-sync' });
    fastify.register(visitCalendarRoutes, { prefix: '/api/v1/visit-calendar' });
  fastify.register(surveyRoutes, { prefix: '/api/v1/surveys' });

  // === Communications & Billing Webhooks ===
  fastify.register(twilioRoutes, { prefix: '/api/webhooks/twilio' });
  fastify.register(unsubscribeRoutes, { prefix: '/api/v1/public/unsubscribe' });
  fastify.post('/api/webhooks/stripe', stripeWebhook);
  fastify.post('/api/v1/webhooks/stripe', stripeWebhook);
  fastify.register(eventRoutes, { prefix: '/api/events' });
  fastify.register(chatRoutes, { prefix: '/api/v1/comms/chat' });

  // === Sales Domain ===
  fastify.register(async (app) => {
    app.addHook('onRequest', verifyToken);
    
    app.register(async (authApp) => {
      authApp.addHook('onRequest', requireRole(['SUPER_ADMIN', 'DOOR_TO_DOOR_SALES', 'MANAGER']));
      authApp.register(canvassRoutes, { prefix: '/sales' });
      authApp.register(territoryRoutes, { prefix: '/sales/territories' });
    });

    app.register(async (authApp) => {
      authApp.addHook('onRequest', requireRole(['SUPER_ADMIN', 'MANAGER']));
      authApp.register(marketingRoutes, { prefix: '/marketing' });
    });
  }, { prefix: '/api/v1' });
  
  fastify.register(agreementRoutes, { prefix: '/api/v1/agreements' });

  // === HR Domain ===
  fastify.register(async (app) => {
    app.addHook('onRequest', verifyToken);
    app.addHook('onRequest', requireRole(['SUPER_ADMIN', 'MANAGER']));
    app.register(hrRoutes, { prefix: '/hr' });
  }, { prefix: '/api/v1' });

  // === Analytics Domain ===
  fastify.register(async (app) => {
    app.addHook('onRequest', verifyToken);
    app.register(analyticsRoutes, { prefix: '/analytics' });
    app.register(auditLogRoutes, { prefix: '/audit-logs' });
  }, { prefix: '/api/v1' });

  // Health Check
  fastify.get('/health', async (req: FastifyRequest, reply: FastifyReply) => {
    reply.send({ status: 'ok', service: 'fastify-api' });
  });

  // Start Fastify
  if (options.listen !== false) {
    await fastify.listen({ port: Number(port), host: '0.0.0.0' });
  } else {
    await fastify.ready();
  }
  if (process.env.ENABLE_BACKGROUND_JOBS !== 'false') {
    startNotificationCron();
    startPreVisitNotificationCron();
    startHealthScoreCron();
    startJobGenerationCron();
    startFollowUpCron();
    startInventoryCron();
    startAutoChargeCron();
  }
  return fastify;
}

if (require.main === module) {
  startFastify().catch(err => {
    fastify.log.error(err);
    process.exit(1);
  });
}
