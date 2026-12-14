import { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import formbody from '@fastify/formbody';
import { verifyUnsubscribeToken } from './optOut';
import { ConsentService } from './ConsentService';

// Feature #19: public one-click email unsubscribe (RFC 8058).
// GET only shows a confirmation page, so link scanners that prefetch URLs
// can't unsubscribe anyone. POST does the unsubscribe; mail clients send it
// with the body "List-Unsubscribe=One-Click".

function page(title: string, body: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>`
    + `<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#1f2937}button{font:inherit;padding:.6rem 1.2rem;border:0;border-radius:.4rem;background:#1d4ed8;color:#fff;cursor:pointer}</style>`
    + `</head><body><h1>${title}</h1>${body}</body></html>`;
}

function readToken(req: FastifyRequest): string | undefined {
  const query = req.query as Record<string, string | undefined>;
  const body = (req.body as Record<string, string | undefined>) || {};
  return query?.token ?? body?.token;
}

export const showUnsubscribePage = async (req: FastifyRequest, reply: FastifyReply) => {
  const token = readToken(req);
  reply.header('Cache-Control', 'no-store').type('text/html');
  if (!verifyUnsubscribeToken(token)) {
    return reply.status(400).send(page('Link not valid', '<p>This unsubscribe link is invalid or incomplete. Reply to any of our emails and we will remove you.</p>'));
  }
  const escaped = encodeURIComponent(token as string);
  return reply.send(page(
    'Unsubscribe from emails',
    `<p>Click below to stop receiving emails from us. Appointment and billing texts are not affected.</p>`
    + `<form method="post" action="?token=${escaped}"><button type="submit">Unsubscribe</button></form>`,
  ));
};

export const unsubscribe = async (req: FastifyRequest, reply: FastifyReply) => {
  const customerId = verifyUnsubscribeToken(readToken(req));
  reply.header('Cache-Control', 'no-store').type('text/html');
  if (!customerId) {
    return reply.status(400).send(page('Link not valid', '<p>This unsubscribe link is invalid or incomplete.</p>'));
  }
  try {
    const found = await ConsentService.unsubscribeEmail(customerId);
    if (!found) {
      return reply.status(404).send(page('Not found', '<p>We could not find this subscription. It may already have been removed.</p>'));
    }
    return reply.send(page('You are unsubscribed', '<p>You will no longer receive emails from us. You can turn them back on any time from your customer portal.</p>'));
  } catch (error) {
    console.error('Error processing unsubscribe:', error);
    return reply.status(500).send(page('Something went wrong', '<p>Please try again in a few minutes.</p>'));
  }
};

const routes: FastifyPluginAsync = async (fastify) => {
  fastify.register(formbody);
  fastify.get('/', showUnsubscribePage);
  fastify.post('/', unsubscribe);
};

export default routes;
