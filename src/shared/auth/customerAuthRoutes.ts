import { createHash, randomBytes } from 'crypto';
import { FastifyPluginAsync } from 'fastify';
import jwt from 'jsonwebtoken';
import { authenticationClient } from '../database';
import { NotificationService } from '../../domains/comms/NotificationService';

const prisma = authenticationClient();
const notifications = new NotificationService();
const LINK_MINUTES = 15;
const LINKS_PER_WINDOW = 5;
const SESSION = '8h';
const MIN_RESPONSE_MS = process.env.NODE_ENV === 'test' ? 0 : 1000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function sendSignInLink(email: string, portalUrl: string) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
  if (!user || user.role !== 'CUSTOMER') return;
  const token = randomBytes(32).toString('base64url');
  // One statement, so the limit holds without a separate read. Old links are cleared as we go.
  await prisma.$executeRaw`DELETE FROM customer_login_tokens WHERE user_id = ${user.id}::uuid AND created_at < now() - interval '1 day'`;
  const created = await prisma.$executeRaw`
    INSERT INTO customer_login_tokens (token_hash, user_id, expires_at)
    SELECT ${hashToken(token)}, ${user.id}::uuid, now() + ${LINK_MINUTES}::int * interval '1 minute'
    WHERE (SELECT count(*) FROM customer_login_tokens
           WHERE user_id = ${user.id}::uuid AND created_at > now() - ${LINK_MINUTES}::int * interval '1 minute') < ${LINKS_PER_WINDOW}::int`;
  if (!created) return;
  // The token sits in the fragment, so it never reaches server or proxy logs.
  const link = `${portalUrl.replace(/\/+$/, '')}/sign-in#token=${token}`;
  await notifications.sendEmail(email, 'Your sign-in link',
    `Use this link to sign in to your customer portal:\n\n${link}\n\nIt works once and expires in ${LINK_MINUTES} minutes. If you did not ask for it, ignore this email.`);
}

const routes: FastifyPluginAsync = async app => {
  // Always answers the same way, at about the same speed, whether or not the account exists.
  app.post('/request-link', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const portalUrl = process.env.CUSTOMER_PORTAL_URL;
    if (!portalUrl || !process.env.JWT_SECRET) return reply.code(503).send({ error: 'Sign-in is not configured' });
    const email = (req.body as { email?: unknown } | null)?.email;
    if (typeof email !== 'string' || email.length > 255 || !/^\s*[^\s@]+@[^\s@]+\s*$/.test(email)) {
      return reply.code(400).send({ error: 'Enter a valid email address' });
    }
    await Promise.all([
      sendSignInLink(email.trim().toLowerCase(), portalUrl).catch(error => req.log.error(error, 'Customer sign-in link failed')),
      new Promise(resolve => setTimeout(resolve, MIN_RESPONSE_MS)),
    ]);
    return reply.code(202).send({ message: 'If that address has an account, a sign-in link is on its way.' });
  });

  app.post('/verify', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const secret = process.env.JWT_SECRET;
    if (!secret) return reply.code(503).send({ error: 'Sign-in is not configured' });
    const token = (req.body as { token?: unknown } | null)?.token;
    const rejected = () => reply.code(401).send({ error: 'This sign-in link has expired or was already used' });
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return rejected();
    const used = await prisma.$queryRaw<{ user_id: string }[]>`
      UPDATE customer_login_tokens SET used_at = now()
      WHERE token_hash = ${hashToken(token)} AND used_at IS NULL AND expires_at > now()
      RETURNING user_id`;
    if (!used[0]) return rejected();
    const user = await prisma.user.findUnique({ where: { id: used[0].user_id }, select: { id: true, tenantId: true, role: true, email: true } });
    if (!user || user.role !== 'CUSTOMER') return rejected();
    return { token: jwt.sign(user, secret, { algorithm: 'HS256', expiresIn: SESSION }), user };
  });
};
export default routes;
