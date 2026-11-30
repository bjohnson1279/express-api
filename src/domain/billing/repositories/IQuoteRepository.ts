import { Quote } from '../entities/Quote';
import { CustomerId, QuoteId, TenantId } from '../valueObjects/Identifiers';

export interface IQuoteRepository {
  findById(id: QuoteId, tenantId: TenantId): Promise<Quote | null>;
  findAll(tenantId?: TenantId, customerId?: CustomerId): Promise<Quote[]>;
  save(quote: Quote): Promise<void>;
}
