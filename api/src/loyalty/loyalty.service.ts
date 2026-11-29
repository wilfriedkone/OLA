import { Injectable } from '@nestjs/common';
import { LedgerType, Prisma, Tier } from '@prisma/client';
import { ControlSettings, VehicleType } from '../domain/controls';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

export interface OrgSettings extends ControlSettings {
  pinMaxAttempts: number;
  pinLockMinutes: number;
  tierWindowMonths: number;
  requireOtpOnAssistedSignup: boolean;
}

export interface TierInfo {
  current: string | null;
  rank: number;
  windowPoints: number;
  next: string | null;
  pointsToNext: number | null;
}

@Injectable()
export class LoyaltyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Paramètres de l'enseigne. Sans ligne en base, les valeurs par défaut du schéma s'appliquent. */
  async settings(organizationId: string, db: Db = this.prisma): Promise<OrgSettings> {
    const s = await db.loyaltySettings.findUnique({ where: { organizationId } });
    return {
      vehicleLiterCaps: (s?.vehicleLiterCaps ?? { MOTO: 15, CAR: 80, TAXI: 80, MINIBUS: 150, TRUCK: 600, OTHER: 100 }) as Partial<
        Record<VehicleType, number>
      >,
      dailyLiterCapPerCustomer: s?.dailyLiterCapPerCustomer ?? 300,
      minVisitAmountXof: s?.minVisitAmountXof ?? 2000,
      minHoursBetweenVisits: s?.minHoursBetweenVisits ?? 4,
      lateSyncMinutes: s?.lateSyncMinutes ?? 30,
      pinMaxAttempts: s?.pinMaxAttempts ?? 3,
      pinLockMinutes: s?.pinLockMinutes ?? 15,
      tierWindowMonths: s?.tierWindowMonths ?? 3,
      requireOtpOnAssistedSignup: s?.requireOtpOnAssistedSignup ?? true,
    };
  }

  /**
   * Niveau du client : points GAGNÉS (EARN, moins les annulations de passages)
   * sur les N derniers mois. Les points dépensés ne font pas baisser le niveau.
   */
  async tier(organizationId: string, customerId: string, now = new Date(), db: Db = this.prisma): Promise<TierInfo> {
    const settings = await this.settings(organizationId, db);
    const since = new Date(now);
    since.setUTCMonth(since.getUTCMonth() - settings.tierWindowMonths);

    const sum = await db.pointsLedgerEntry.aggregate({
      where: {
        customerId,
        createdAt: { gt: since },
        OR: [{ type: LedgerType.EARN }, { type: LedgerType.REVERSAL, transactionId: { not: null } }],
      },
      _sum: { delta: true },
    });
    const windowPoints = Math.max(sum._sum.delta ?? 0, 0);
    const tiers = await db.tier.findMany({ where: { organizationId }, orderBy: { rank: 'asc' } });
    return tierFromPoints(tiers, windowPoints);
  }
}

export function tierFromPoints(tiers: Pick<Tier, 'name' | 'rank' | 'minPoints'>[], windowPoints: number): TierInfo {
  const sorted = [...tiers].sort((a, b) => a.rank - b.rank);
  let current: (typeof sorted)[number] | null = null;
  for (const t of sorted) if (windowPoints >= t.minPoints) current = t;
  const next = sorted.find((t) => t.minPoints > windowPoints) ?? null;
  return {
    current: current?.name ?? null,
    rank: current?.rank ?? 0,
    windowPoints,
    next: next?.name ?? null,
    pointsToNext: next ? next.minPoints - windowPoints : null,
  };
}
