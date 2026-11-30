import { Invoice } from '../entities/Invoice';
import { CustomerId, InvoiceId, JobId, TenantId } from '../valueObjects/Identifiers';

export interface IInvoiceRepository {
  findById(id: InvoiceId, tenantId?: TenantId): Promise<Invoice | null>;
  findByJobId(jobId: JobId, tenantId?: TenantId): Promise<Invoice | null>;
  findOutstanding(tenantId?: TenantId): Promise<Invoice[]>;
  findAll(tenantId?: TenantId, customerId?: CustomerId): Promise<Invoice[]>;
  save(invoice: Invoice): Promise<void>;
}
