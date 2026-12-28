import { FastifyRequest, FastifyReply } from 'fastify';
import { AgreementService } from './AgreementService';
import { getStorageAdapter, isS3Storage } from '../../shared/storage';
import { PrismaClient } from '../../shared/database';
import { SessionActor } from '../../shared/auth/session';
import path from 'path';
import fs from 'fs';

const agreementService = new AgreementService();
const prisma = new PrismaClient();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const generateAgreement = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { tenantId, customerId, propertyId, cadence, recurringAmount, startDate } = (req.body as any);
    const agreement = await agreementService.generateAgreement(
      tenantId, customerId, propertyId, cadence, recurringAmount, new Date(startDate)
    );
    reply.status(201).send(agreement);
  } catch (error: any) {
    reply.status(500).send({ error: error.message });
  }
};

export const signAgreement = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    const signatureSvg = (req.body as any)?.signatureSvg;
    const actor = (req as any).user as SessionActor;
    if (!UUID.test(id)) return reply.status(400).send({ error: 'Invalid agreement ID' });
    if (typeof signatureSvg !== 'string' || !signatureSvg.trim()) return reply.status(400).send({ error: 'A signature is required' });
    // Staff sign within their tenant; customers only sign their own agreements.
    const signable = await prisma.serviceAgreement.findFirst({
      where: { id, tenantId: actor.tenantId, ...(actor.role === 'CUSTOMER' ? { customer: { userId: actor.id } } : {}) },
      select: { status: true }
    });
    if (!signable) return reply.status(404).send({ error: 'Agreement not found' });
    if (signable.status === 'signed') return reply.status(409).send({ error: 'This agreement is already signed' });
    if (signable.status === 'cancelled') return reply.status(409).send({ error: 'This agreement was cancelled' });
    const agreement = await agreementService.signAgreement(id, signatureSvg);
    reply.send(agreement);
  } catch (error: any) {
    reply.status(500).send({ error: error.message });
  }
};

export const downloadAgreement = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    if (!UUID.test(id)) {
      return reply.status(400).send({ error: 'Invalid agreement ID' });
    }
    if (isS3Storage()) {
      const stream = await getStorageAdapter().getObjectStream(`agreements/${id}.pdf`);
      if (stream) {
        return reply.type('application/pdf')
          .header('Content-Disposition', 'attachment; filename="agreement.pdf"')
          .send(stream);
      }
      return reply.status(404).send({ error: 'Agreement PDF not found' });
    }

    const pdfPath = path.join(process.cwd(), `uploads/agreements/${id}.pdf`);
    
    if (fs.existsSync(pdfPath)) {
      return reply.type('application/pdf')
        .header('Content-Disposition', 'attachment; filename="agreement.pdf"')
        .send(fs.createReadStream(pdfPath));
    } else {
      reply.status(404).send({ error: 'Agreement PDF not found' });
    }
  } catch (error: any) {
    reply.status(500).send({ error: error.message });
  }
};
