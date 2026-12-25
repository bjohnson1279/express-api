import PDFDocument from 'pdfkit';
import { PrismaClient } from '../../shared/database';
import { getStorageAdapter, isS3Storage } from '../../shared/storage';
import fs from 'fs';
import path from 'path';
import { PrismaServiceAgreementRepository } from '../../infrastructure/sales/PrismaServiceAgreementRepository';
import { GenerateAgreementUseCase } from '../../application/sales/GenerateAgreementUseCase';
import { SignAgreementUseCase } from '../../application/sales/SignAgreementUseCase';

const prisma = new PrismaClient();
const agreementRepo = new PrismaServiceAgreementRepository(prisma);
const generateAgreementUseCase = new GenerateAgreementUseCase(agreementRepo);
const signAgreementUseCase = new SignAgreementUseCase(agreementRepo, prisma);

export class AgreementService {
  public async generateAgreement(
    tenantId: string,
    customerId: string,
    propertyId: string,
    cadence: any,
    recurringAmount: number,
    startDate: Date
  ) {
    // Execute DDD Use Case
    const agreement = await generateAgreementUseCase.execute({
      tenantId,
      customerId,
      propertyId,
      cadence,
      recurringAmount,
      startDate
    });

    if (isS3Storage()) {
      const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        const doc = new PDFDocument();
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        doc.fontSize(25).text('Service Agreement', 100, 100);
        doc.fontSize(12).text(`Agreement ID: ${agreement.id}`);
        doc.text(`Tenant ID: ${tenantId}`);
        doc.text(`Customer ID: ${customerId}`);
        doc.text(`Property ID: ${propertyId}`);
        doc.text(`Cadence: ${cadence}`);
        doc.text(`Recurring Amount: $${recurringAmount}`);
        doc.text(`Start Date: ${startDate.toISOString()}`);
        doc.end();
      });
      await getStorageAdapter().putObject(`agreements/${agreement.id}.pdf`, pdfBuffer, 'application/pdf');
    } else {
      const pdfPath = path.join(process.cwd(), `uploads/agreements/${agreement.id}.pdf`);
      
      // Ensure directory exists
      const dir = path.dirname(pdfPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const doc = new PDFDocument();
      doc.pipe(fs.createWriteStream(pdfPath));
      doc.fontSize(25).text('Service Agreement', 100, 100);
      doc.fontSize(12).text(`Agreement ID: ${agreement.id}`);
      doc.text(`Tenant ID: ${tenantId}`);
      doc.text(`Customer ID: ${customerId}`);
      doc.text(`Property ID: ${propertyId}`);
      doc.text(`Cadence: ${cadence}`);
      doc.text(`Recurring Amount: $${recurringAmount}`);
      doc.text(`Start Date: ${startDate.toISOString()}`);
      doc.end();
    }

    agreement.setPdfUrl(`/uploads/agreements/${agreement.id}.pdf`);
    await agreementRepo.save(agreement);

    return await prisma.serviceAgreement.findUnique({
      where: { id: agreement.id }
    });
  }

  public async signAgreement(agreementId: string, signatureSvg: string) {
    // Execute DDD Use Case enforcing domain invariants
    const { agreement } = await signAgreementUseCase.execute({
      agreementId,
      signatureSvg
    });

    return await prisma.serviceAgreement.findUnique({
      where: { id: agreement.id }
    });
  }
}
