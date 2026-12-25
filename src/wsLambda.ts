import { authenticate } from './shared/auth/session';
import { eventBus } from './domains/comms/eventBus';

/**
 * AWS API Gateway WebSocket Lambda handler for $connect / $disconnect.
 * Keeps real-time multi-tenant event push fully serverless when EVENT_BUS_DRIVER=apigw-ws.
 */
export async function handler(event: any) {
  const routeKey = event?.requestContext?.routeKey;
  const connectionId = event?.requestContext?.connectionId;
  if (!connectionId) return { statusCode: 400, body: 'Missing connectionId' };

  if (routeKey === '$connect') {
    const token =
      event?.headers?.Authorization ||
      event?.headers?.authorization ||
      (event?.queryStringParameters?.token ? `Bearer ${event.queryStringParameters.token}` : undefined);
    try {
      const actor = await authenticate(token);
      await eventBus.registerWebSocketConnection(connectionId, actor.tenantId, actor.id);
      return { statusCode: 200, body: 'Connected' };
    } catch {
      return { statusCode: 401, body: 'Unauthorized' };
    }
  }

  if (routeKey === '$disconnect') {
    const tenantId =
      event?.requestContext?.authorizer?.tenantId ||
      event?.queryStringParameters?.tenantId;
    if (tenantId) {
      await eventBus.unregisterWebSocketConnection(connectionId, tenantId);
    }
    return { statusCode: 200, body: 'Disconnected' };
  }

  return { statusCode: 200, body: 'OK' };
}
