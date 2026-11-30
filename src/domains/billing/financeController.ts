import { FastifyRequest, FastifyReply } from 'fastify';
import { AuthRequest } from '../../shared/middleware/authMiddleware';
import { PrismaClient } from '../../shared/database';
import { syncToErp } from './erpIntegration';
import { PrismaQuoteRepository } from '../../infrastructure/billing/PrismaQuoteRepository';
import { PrismaInvoiceRepository } from '../../infrastructure/billing/PrismaInvoiceRepository';
import { PrismaPaymentRepository } from '../../infrastructure/billing/PrismaPaymentRepository';
import { AcceptQuoteUseCase } from '../../application/billing/AcceptQuoteUseCase';
import { RecordPaymentUseCase } from '../../application/billing/RecordPaymentUseCase';
import { GetFinancialReportUseCase } from '../../application/billing/GetFinancialReportUseCase';

const prisma = new PrismaClient();
const quoteRepo = new PrismaQuoteRepository(prisma);
const invoiceRepo = new PrismaInvoiceRepository(prisma);
const paymentRepo = new PrismaPaymentRepository(prisma);

const acceptQuoteUseCase = new AcceptQuoteUseCase(quoteRepo, prisma);
const recordPaymentUseCase = new RecordPaymentUseCase(invoiceRepo, paymentRepo);
const getFinancialReportUseCase = new GetFinancialReportUseCase(prisma);

export const getFinancialReport = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const tenantId = ((req as any).user as any)?.tenantId;
    const report = await getFinancialReportUseCase.execute(tenantId);
    reply.send(report);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const getInvoices = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const invoices = await prisma.invoice.findMany({
      include: {
        job: {
          include: { customer: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    reply.send(invoices);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const createInvoice = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { jobId, totalAmount } = (req.body as any);
    const invoice = await prisma.invoice.create({
      data: {
        jobId,
        totalAmount,
        status: 'unpaid'
      }
    });
    // Update job status to invoiced
    await prisma.job.update({
      where: { id: jobId },
      data: { status: 'invoiced' }
    });
    reply.status(201).send(invoice);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const markInvoicePaid = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    const invoice = await prisma.invoice.update({
      where: { id },
      data: { status: 'paid' },
      include: {
        job: {
          include: { customer: true }
        }
      }
    });
    reply.send(invoice);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const createQuote = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { customerId, propertyId, totalAmount } = (req.body as any);
    const quote = await prisma.quote.create({
      data: {
        customerId,
        propertyId,
        totalAmount,
        status: 'draft'
      }
    });
    reply.status(201).send(quote);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const getQuotes = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const quotes = await prisma.quote.findMany({
      include: { customer: true, property: true },
      orderBy: { createdAt: 'desc' }
    });
    reply.send(quotes);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};

export const acceptQuote = async (req: AuthRequest, reply: FastifyReply) => {
  try {
    const { id } = (req.params as any);
    const tenantId = req.user?.tenantId!;
    const result = await acceptQuoteUseCase.execute({ quoteId: id, tenantId });
    reply.send(result);
  } catch (error: any) {
    console.error(error);
    reply.status(error.message?.includes('not found') ? 404 : 500).send({ error: error.message || 'Internal server error' });
  }
};

export const recordPayment = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { invoiceId, customerId, amount, method } = (req.body as any);
    const tenantId = ((req as any).user as any)?.tenantId || '';
    const payment = await recordPaymentUseCase.execute({
      tenantId,
      customerId,
      amount: parseFloat(amount),
      method,
      invoiceId
    });
    reply.status(201).send(payment);
  } catch (error: any) {
    console.error(error);
    reply.status(400).send({ error: error.message || 'Payment operation failed' });
  }
};

export const triggerErpSync = async (req: FastifyRequest, reply: FastifyReply) => {
  try {
    const { provider, resourceId, resourceType, payload } = (req.body as any);
    const log = await syncToErp(provider, resourceId, resourceType, payload);
    reply.status(201).send(log);
  } catch (error) {
    console.error(error);
    reply.status(500).send({ error: 'Internal server error' });
  }
};
