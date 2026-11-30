export type RiskTier = 'low' | 'medium' | 'high';

export class HealthScore {
  public readonly score: number;
  public readonly riskLevel: RiskTier;
  public readonly factors: Record<string, any>;
  public readonly calculatedAt: Date;

  constructor(score: number, factors: Record<string, any> = {}, calculatedAt: Date = new Date()) {
    // Invariant: clamped between 0 and 100
    this.score = Math.max(0, Math.min(100, Math.round(score)));
    this.factors = Object.freeze({ ...factors });
    this.calculatedAt = calculatedAt;

    if (this.score < 40) {
      this.riskLevel = 'high';
    } else if (this.score <= 70) {
      this.riskLevel = 'medium';
    } else {
      this.riskLevel = 'low';
    }
    Object.freeze(this);
  }

  public isHighRisk(): boolean {
    return this.riskLevel === 'high';
  }

  public equals(other: HealthScore): boolean {
    return this.score === other.score && this.riskLevel === other.riskLevel;
  }
}
