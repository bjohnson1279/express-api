import { FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '../../shared/database';
import twilio from 'twilio';
import { eventBus } from '../comms/eventBus';
import { classifySmsKeyword } from './optOut';
import { ConsentService } from './ConsentService';

const prisma = new PrismaClient();

/**
 * Twilio webhooks are public, so they must prove they came from Twilio.
 * Validation runs whenever a real TWILIO_AUTH_TOKEN is configured. Set
 * TWILIO_WEBHOOK_BASE_URL to the public origin Twilio calls when the API sits
 * behind a proxy, because the signature covers the exact URL.
 */
export function isValidTwilioRequest(req: FastifyRequest): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) return true;
  const signature = req.headers['x-twilio-signature'];
  if (typeof signature !== 'string') return false;
  const base = process.env.TWILIO_WEBHOOK_BASE_URL || `${req.protocol}://${req.hostname}`;
  const url = `${base.replace(/\/$/, '')}${req.url}`;
  return twilio.validateRequest(authToken, signature, url, (req.body as Record<string, string>) || {});
}

export class TwilioWebhookController {

  static async handleInboundSms(req: FastifyRequest, reply: FastifyReply) {
    if (!isValidTwilioRequest(req)) {
      return reply.status(403).send('Invalid Twilio signature');
    }

    const { From, Body, To } = (req.body as any) || {}; // Twilio sends form-urlencoded data

    try {
      const keywordAction = classifySmsKeyword(Body);
      if (keywordAction && From) {
        // STOP / START are consent changes, logged per customer by ConsentService.
        await ConsentService.applySmsKeyword(From, keywordAction, String(Body).trim());
      } else if (From) {
        // Webhooks carry no session, so the tenant comes from the customer that owns the number.
        const customerPhone = await prisma.customerPhone.findFirst({
          where: { phoneNumber: From },
          include: { customer: { include: { user: { select: { tenantId: true } } } } },
        });
        const tenantId = customerPhone?.customer?.user?.tenantId;

        if (customerPhone && tenantId) {
          await prisma.contactLog.create({
            data: {
              tenantId,
              customerId: customerPhone.customerId,
              channel: 'SMS',
              direction: 'INBOUND',
              summary: `Received SMS: ${Body}`
            }
          });
          eventBus.broadcast('sms_received', { From, Body, To }, tenantId);
        }
      }

      // Empty TwiML: Twilio sends the carrier-required STOP/START confirmations itself.
      const twiml = new twilio.twiml.MessagingResponse();
      reply.type('text/xml').send(twiml.toString());
    } catch (error) {
      console.error('Error handling inbound SMS:', error);
      reply.status(500).send('Internal Server Error');
    }
  }

  static async handleVoiceGather(req: FastifyRequest, reply: FastifyReply) {
    if (!isValidTwilioRequest(req)) {
      return reply.status(403).send('Invalid Twilio signature');
    }

    const { Digits } = (req.body as any) || {};
    const twiml = new twilio.twiml.VoiceResponse();

    if (Digits === '1') {
      twiml.say('Connecting you to customer service.');
      twiml.dial(process.env.CUSTOMER_SERVICE_NUMBER || '+18005550199');
    } else {
      twiml.say('Invalid input. Goodbye.');
    }

    reply.type('text/xml').send(twiml.toString());
  }
}
