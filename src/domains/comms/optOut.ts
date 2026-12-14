import crypto from 'crypto';

// Feature #19: SMS keyword handling and one-click email unsubscribe.
//
// Keywords follow the CTIA / Twilio defaults plus the words the FCC lists as a
// "reasonable means" of revoking consent (47 CFR 64.1200(a)(10)): stop, quit,
// end, revoke, opt out, cancel, unsubscribe. A message counts as a keyword only
// when the whole message is the keyword, the same rule Twilio applies.

export type SmsKeywordAction = 'OPT_OUT' | 'OPT_IN';

const OPT_OUT_KEYWORDS = new Set([
  'STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT', 'OPT OUT',
]);
const OPT_IN_KEYWORDS = new Set(['START', 'UNSTOP', 'YES']);

export function classifySmsKeyword(body: unknown): SmsKeywordAction | null {
  if (typeof body !== 'string') return null;
  const normalized = body
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/[\s-]+/g, ' ')
    .toUpperCase();
  if (OPT_OUT_KEYWORDS.has(normalized)) return 'OPT_OUT';
  if (OPT_IN_KEYWORDS.has(normalized)) return 'OPT_IN';
  return null;
}

function unsubscribeSecret(): string | null {
  return process.env.UNSUBSCRIBE_SECRET || null;
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`unsubscribe:${payload}`).digest('base64url');
}

/** Stateless token: base64url(customerId).hmac. Null when no secret is configured. */
export function signUnsubscribeToken(customerId: string): string | null {
  const secret = unsubscribeSecret();
  if (!secret) return null;
  const payload = Buffer.from(customerId, 'utf8').toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the customer id the token was issued for, or null if it is invalid. */
export function verifyUnsubscribeToken(token: unknown): string | null {
  const secret = unsubscribeSecret();
  if (!secret || typeof token !== 'string') return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  const customerId = Buffer.from(payload, 'base64url').toString('utf8');
  return customerId || null;
}

/** Public one-click unsubscribe URL, or null when PUBLIC_API_URL / UNSUBSCRIBE_SECRET are unset. */
export function buildUnsubscribeUrl(customerId: string): string | null {
  const base = process.env.PUBLIC_API_URL;
  const token = signUnsubscribeToken(customerId);
  if (!base || !token) return null;
  return `${base.replace(/\/$/, '')}/api/v1/public/unsubscribe?token=${encodeURIComponent(token)}`;
}

/** RFC 2369 / RFC 8058 headers that let mail clients show a one-click unsubscribe button. */
export function listUnsubscribeHeaders(customerId: string): Record<string, string> | null {
  const url = buildUnsubscribeUrl(customerId);
  if (!url) return null;
  return {
    'List-Unsubscribe': `<${url}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}
