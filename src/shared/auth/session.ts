import { authenticationClient } from '../database';
import { callbackActor } from '../../domains/crm/callbackService';
const prisma = authenticationClient();
export interface SessionActor { id: string; tenantId: string; role: string; email: string }
export class SessionError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function authenticate(authorization?: string): Promise<SessionActor> {
  const identity = callbackActor(authorization);
  const claims = JSON.parse(Buffer.from(authorization!.slice(7).split('.')[1], 'base64url').toString());
  const actor = await prisma.user.findUnique({ where: { id: identity.id }, select: { id: true, tenantId: true, role: true, email: true } });
  if (!actor || actor.tenantId !== identity.tenantId || actor.role !== claims.role) throw new SessionError(401, 'Session is no longer valid');
  return actor;
}
export const staffRoles = ['SUPER_ADMIN', 'MANAGER', 'DISPATCHER', 'CUSTOMER_SERVICE_REP', 'DOOR_TO_DOOR_SALES'];
// Canonical commands authorize resource ownership and role in PostgreSQL.
export function requiredRoles(path: string): string[] | null {
  const route = path.split('?')[0].replace(/\/$/, '');
  if (route === '/graphql') return null;
  if (route === '/api/v1/customers/me') return ['CUSTOMER'];
  // Customers book, move and cancel only their own visits (booking_api).
  if (/^\/api\/v1\/booking(\/slots|\/[^/]+\/(reschedule|cancel))?$/.test(route)) return [...staffRoles, 'CUSTOMER'];
  // The controller limits customers to their own agreements.
  if (/^\/api\/v1\/agreements\/[^/]+\/sign$/.test(route)) return [...staffRoles, 'CUSTOMER'];
  if (/^\/api\/v1\/(callbacks|inspections|devices|catalog|recurring|profitability|commercial|jobs|playbooks|safety|visit-calendar)(\/|$)/.test(route)) return null;
  if (/^\/api\/(?:v1\/)?(hr|finance|inventory|marketing|quotes|invoices|payments|commissions|expenses|accounting)(\/|$)/.test(route)) return ['SUPER_ADMIN', 'MANAGER'];
  if (/^\/api\/(?:v1\/)?dispatch(\/|$)/.test(route)) return ['SUPER_ADMIN', 'MANAGER', 'DISPATCHER'];
  return staffRoles;
}
