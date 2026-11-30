import { SalesCampaign } from '../entities/SalesCampaign';

export interface ICampaignRepository {
  findById(id: string, tenantId?: string): Promise<SalesCampaign | null>;
  findAll(tenantId?: string): Promise<SalesCampaign[]>;
  save(campaign: SalesCampaign): Promise<void>;
}
