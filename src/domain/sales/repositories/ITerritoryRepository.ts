import { Territory } from '../entities/Territory';

export interface ITerritoryRepository {
  findById(id: string, tenantId?: string): Promise<Territory | null>;
  findAll(tenantId?: string): Promise<Territory[]>;
  save(territory: Territory): Promise<void>;
}
