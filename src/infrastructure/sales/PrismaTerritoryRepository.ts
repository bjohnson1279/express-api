import { PrismaClient } from '../../shared/database';
import { Territory } from '../../domain/sales/entities/Territory';
import { TerritoryPolygon } from '../../domain/sales/valueObjects/TerritoryPolygon';
import { ITerritoryRepository } from '../../domain/sales/repositories/ITerritoryRepository';
import { Money } from '../../domain/billing/valueObjects/Money';

export class PrismaTerritoryRepository implements ITerritoryRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async findById(id: string, tenantId?: string): Promise<Territory | null> {
    const where: any = { id };
    if (tenantId) where.tenantId = tenantId;

    const row = await this.prisma.territory.findFirst({ where });
    if (!row) return null;

    return this.mapToDomain(row);
  }

  public async findAll(tenantId?: string): Promise<Territory[]> {
    const where: any = {};
    if (tenantId) where.tenantId = tenantId;

    const rows = await this.prisma.territory.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });

    return rows.map(r => this.mapToDomain(r));
  }

  public async save(territory: Territory): Promise<void> {
    await this.prisma.territory.upsert({
      where: { id: territory.id },
      create: {
        id: territory.id,
        tenantId: territory.tenantId,
        name: territory.name,
        description: territory.description,
        assignedRepId: territory.assignedRepId,
        color: territory.color,
        polygonCoordinates: territory.polygon.toJSON() as any,
        quotaTarget: territory.quotaTarget.toDollars(),
        isActive: territory.isActive
      },
      update: {
        name: territory.name,
        description: territory.description,
        assignedRepId: territory.assignedRepId,
        color: territory.color,
        polygonCoordinates: territory.polygon.toJSON() as any,
        quotaTarget: territory.quotaTarget.toDollars(),
        isActive: territory.isActive
      }
    });
  }

  private mapToDomain(row: any): Territory {
    const coords = Array.isArray(row.polygonCoordinates)
      ? row.polygonCoordinates
      : (typeof row.polygonCoordinates === 'string' ? JSON.parse(row.polygonCoordinates) : []);

    const polygon = new TerritoryPolygon(coords);

    return new Territory({
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      polygon,
      description: row.description,
      assignedRepId: row.assignedRepId,
      color: row.color,
      quotaTarget: Money.fromDollars(Number(row.quotaTarget || 0)),
      isActive: row.isActive ?? true,
      createdAt: row.createdAt || undefined
    });
  }
}
