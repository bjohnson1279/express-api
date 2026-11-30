import { PrismaClient } from '../../shared/database';
import { ITerritoryRepository } from '../../domain/sales/repositories/ITerritoryRepository';
import { TerritoryPerformanceCalculator } from '../../domain/sales/services/TerritoryPerformanceCalculator';

export class GetTerritoriesUseCase {
  constructor(
    private readonly territoryRepo: ITerritoryRepository,
    private readonly prisma: PrismaClient
  ) {}

  public async execute(tenantId: string) {
    const rawTerritories = await this.prisma.territory.findMany({
      where: { tenantId },
      include: {
        assignedRep: {
          select: { id: true, email: true, role: true }
        },
        canvassPins: {
          select: { id: true, status: true, isDoNotKnock: true }
        },
        doNotKnockRecords: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return rawTerritories.map(t => {
      const totalPins = t.canvassPins.length;
      const pitched = t.canvassPins.filter(p => p.status === 'PITCHED').length;
      const sold = t.canvassPins.filter(p => p.status === 'SOLD').length;
      const notHome = t.canvassPins.filter(p => p.status === 'NOT_HOME').length;
      const notInterested = t.canvassPins.filter(p => p.status === 'NOT_INTERESTED').length;
      const dnkCount = t.canvassPins.filter(p => p.isDoNotKnock).length + t.doNotKnockRecords.length;

      const stats = TerritoryPerformanceCalculator.calculate({
        totalPins,
        pitched,
        sold,
        notHome,
        notInterested,
        dnkCount
      });

      return {
        ...t,
        stats
      };
    });
  }
}
