import { IQuoteRepository } from '../../domain/billing/repositories/IQuoteRepository';
import { PrismaClient } from '../../shared/database';
import { eventBus } from '../../domains/comms/eventBus';

export interface AcceptQuoteCommand {
  quoteId: string;
  tenantId: string;
}

export interface AcceptQuoteResult {
  quote: {
    id: string;
    status: string;
    customerId: string;
    propertyId: string;
    totalAmount: number;
    acceptedAt?: Date;
  };
  job: any;
}

export class AcceptQuoteUseCase {
  constructor(
    private readonly quoteRepo: IQuoteRepository,
    private readonly prisma: PrismaClient
  ) {}

  public async execute(command: AcceptQuoteCommand): Promise<AcceptQuoteResult> {
    const quote = await this.quoteRepo.findById(command.quoteId, command.tenantId);
    if (!quote) {
      throw new Error(`Quote ${command.quoteId} not found`);
    }

    // Enforce aggregate invariants
    quote.accept();

    // Persist aggregate state
    await this.quoteRepo.save(quote);

    // Cross-aggregate invariant: provision corresponding draft service job
    const newJob = await this.prisma.job.create({
      data: {
        tenantId: command.tenantId || quote.tenantId,
        customerId: quote.customerId,
        propertyId: quote.propertyId,
        status: 'draft'
      }
    });

    const quoteDto = {
      id: quote.id,
      status: quote.status,
      customerId: quote.customerId,
      propertyId: quote.propertyId,
      totalAmount: quote.totalAmount.toDollars(),
      acceptedAt: quote.acceptedAt
    };

    // Publish domain event
    eventBus.broadcast('quote_accepted', { quote: quoteDto, job: newJob }, command.tenantId);

    return {
      quote: quoteDto,
      job: newJob
    };
  }
}
