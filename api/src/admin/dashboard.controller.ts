import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AdminAuth, AdminGuard, Auth } from '../common/auth';
import { uuid, ZodPipe } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { period, periodQuery, stationScope } from './admin-common';

const query = z.object({ ...periodQuery, stationId: uuid.optional() });

@Controller('admin/dashboard')
@UseGuards(AdminGuard)
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  /** Indicateurs de la période (par défaut les 7 derniers jours). */
  @Get()
  async dashboard(@Auth() auth: AdminAuth, @Query(new ZodPipe(query)) q: z.infer<typeof query>) {
    const stationId = stationScope(auth, q.stationId);
    const { from, to } = period(q);
    const txWhere: Prisma.TransactionWhereInput = {
      organizationId: auth.org,
      status: 'VALIDATED',
      occurredAt: { gte: from, lt: to },
      ...(stationId ? { stationId } : {}),
    };
    const stationSql = stationId ? Prisma.sql`AND t."stationId" = ${stationId}::uuid` : Prisma.empty;

    const [
      customersTotal,
      newCustomers,
      passages,
      visits,
      byProduct,
      activeCustomers,
      returning,
      earned,
      redeemed,
      redemptions,
      reviewStats,
      reviewsNew,
      alertsOpen,
      daily,
      attendants,
      products,
    ] = await Promise.all([
      this.prisma.customer.count({ where: { organizationId: auth.org, status: { not: 'DELETED' } } }),
      this.prisma.customer.count({ where: { organizationId: auth.org, createdAt: { gte: from, lt: to }, ...(stationId ? { registeredAtStationId: stationId } : {}) } }),
      this.prisma.transaction.count({ where: txWhere }),
      this.prisma.transaction.count({ where: { ...txWhere, countsAsVisit: true } }),
      this.prisma.transaction.groupBy({ by: ['productId'], where: txWhere, _sum: { amountXof: true, liters: true, pointsAwarded: true }, _count: true }),
      this.prisma.transaction.findMany({ where: txWhere, distinct: ['customerId'], select: { customerId: true } }),
      this.prisma.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM (
          SELECT t."customerId" FROM "Transaction" t
          WHERE t."organizationId" = ${auth.org}::uuid AND t.status = 'VALIDATED' AND t."countsAsVisit" = true
            AND t."occurredAt" >= ${from} AND t."occurredAt" < ${to} ${stationSql}
          GROUP BY t."customerId" HAVING COUNT(*) >= 2) x`,
      this.prisma.pointsLedgerEntry.aggregate({
        where: { organizationId: auth.org, type: 'EARN', createdAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
        _sum: { delta: true },
      }),
      this.prisma.pointsLedgerEntry.aggregate({
        where: { organizationId: auth.org, type: 'REDEEM', createdAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
        _sum: { delta: true },
      }),
      this.prisma.redemption.count({ where: { status: 'FULFILLED', createdAt: { gte: from, lt: to }, reward: { organizationId: auth.org }, ...(stationId ? { stationId } : {}) } }),
      this.prisma.review.aggregate({
        where: { organizationId: auth.org, createdAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
        _avg: { rating: true },
        _count: true,
      }),
      this.prisma.review.count({ where: { organizationId: auth.org, status: 'NEW', ...(stationId ? { stationId } : {}) } }),
      this.prisma.fraudAlert.groupBy({
        by: ['severity'],
        where: { organizationId: auth.org, status: 'OPEN', ...(stationId ? { stationId } : {}) },
        _count: true,
      }),
      this.prisma.$queryRaw<{ day: Date; liters: Prisma.Decimal | null; amount: bigint | null; passages: bigint }[]>`
        SELECT date_trunc('day', t."occurredAt") AS day,
               SUM(t.liters) AS liters, SUM(t."amountXof") AS amount, COUNT(*) AS passages
        FROM "Transaction" t
        WHERE t."organizationId" = ${auth.org}::uuid AND t.status = 'VALIDATED'
          AND t."occurredAt" >= ${from} AND t."occurredAt" < ${to} ${stationSql}
        GROUP BY 1 ORDER BY 1`,
      this.attendantRanking(auth.org, stationId, from, to),
      this.prisma.product.findMany({ where: { organizationId: auth.org }, select: { id: true, name: true, category: true, unit: true, sortOrder: true } }),
    ]);

    // Série jour par jour complète (les jours sans passage valent 0).
    const byDay = new Map(daily.map((d) => [d.day.toISOString().slice(0, 10), d]));
    const series = [];
    for (let t = from.getTime(); t < to.getTime(); t += 86_400_000) {
      const key = new Date(t).toISOString().slice(0, 10);
      const d = byDay.get(key);
      series.push({ day: key, liters: d?.liters ? Number(d.liters) : 0, amountXof: Number(d?.amount ?? 0), passages: Number(d?.passages ?? 0) });
    }

    const productById = new Map(products.map((p) => [p.id, p]));
    const productRows = byProduct
      .map((g) => {
        const p = productById.get(g.productId);
        return {
          productId: g.productId,
          name: p?.name ?? '?',
          category: p?.category ?? null,
          sortOrder: p?.sortOrder ?? 99,
          passages: g._count,
          amountXof: g._sum.amountXof ?? 0,
          liters: g._sum.liters ? Number(g._sum.liters) : null,
          points: g._sum.pointsAwarded ?? 0,
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    return {
      period: { from: from.toISOString().slice(0, 10), to: new Date(to.getTime() - 86_400_000).toISOString().slice(0, 10) },
      customers: { total: customersTotal, new: newCustomers, active: activeCustomers.length, returning: Number(returning[0]?.n ?? 0) },
      passages: { total: passages, visits },
      fuelLiters: productRows.reduce((s, p) => s + (p.liters ?? 0), 0),
      amountXof: productRows.reduce((s, p) => s + p.amountXof, 0),
      byProduct: productRows,
      points: { earned: earned._sum.delta ?? 0, redeemed: -(redeemed._sum.delta ?? 0), redemptions },
      reviews: { count: reviewStats._count, average: reviewStats._avg.rating ? Math.round(reviewStats._avg.rating * 10) / 10 : null, toProcess: reviewsNew },
      alerts: {
        open: alertsOpen.reduce((s, a) => s + a._count, 0),
        critical: alertsOpen.find((a) => a.severity === 'CRITICAL')?._count ?? 0,
      },
      capture: await this.captureRate(auth.org, stationId, from, to),
      daily: series,
      attendants,
    };
  }

  /**
   * Taux de capture : part des litres sortis des pompes qui ont été enregistrés pour des clients,
   * sur les services fermés de la période. null tant qu'aucun service n'a été fermé.
   */
  private async captureRate(org: string, stationId: string | undefined, from: Date, to: Date) {
    const where: Prisma.ReconciliationLineWhereInput = {
      shift: { station: { organizationId: org }, status: { in: ['CLOSED', 'REVIEWED'] }, endedAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
    };
    const [sum, shifts, gaps] = await Promise.all([
      this.prisma.reconciliationLine.aggregate({ where, _sum: { pumpedLiters: true, loyaltyLiters: true } }),
      this.prisma.shift.count({ where: where.shift as Prisma.ShiftWhereInput }),
      this.prisma.reconciliationLine.count({ where: { ...where, overCaptured: true } }),
    ]);
    const pumped = Number(sum._sum.pumpedLiters ?? 0);
    const loyalty = Number(sum._sum.loyaltyLiters ?? 0);
    if (!shifts) return null;
    return { rate: pumped > 0 ? Math.round((loyalty / pumped) * 1000) / 1000 : 0, pumpedLiters: pumped, loyaltyLiters: loyalty, shifts, gaps };
  }

  private async attendantRanking(org: string, stationId: string | undefined, from: Date, to: Date) {
    const stationFilter = stationId ? { stationId } : {};
    const [staff, tx, signups, ratings] = await Promise.all([
      this.prisma.staffUser.findMany({
        where: { organizationId: org, role: { in: ['ATTENDANT', 'CASHIER'] }, ...stationFilter },
        select: { id: true, firstName: true, lastName: true, active: true },
      }),
      this.prisma.transaction.groupBy({
        by: ['attendantId'],
        where: { organizationId: org, status: 'VALIDATED', occurredAt: { gte: from, lt: to }, ...stationFilter },
        _count: true,
        _sum: { amountXof: true },
      }),
      this.prisma.customer.groupBy({
        by: ['registeredById'],
        where: { organizationId: org, createdAt: { gte: from, lt: to }, registeredById: { not: null } },
        _count: true,
      }),
      this.prisma.review.groupBy({
        by: ['attendantId'],
        where: { organizationId: org, createdAt: { gte: from, lt: to }, ...stationFilter },
        _avg: { rating: true },
        _count: true,
      }),
    ]);
    return staff
      .map((s) => {
        const t = tx.find((x) => x.attendantId === s.id);
        const r = ratings.find((x) => x.attendantId === s.id);
        return {
          id: s.id,
          name: `${s.firstName} ${s.lastName}`.trim(),
          active: s.active,
          passages: t?._count ?? 0,
          amountXof: t?._sum.amountXof ?? 0,
          signups: signups.find((x) => x.registeredById === s.id)?._count ?? 0,
          averageRating: r?._avg.rating ? Math.round(r._avg.rating * 10) / 10 : null,
          reviews: r?._count ?? 0,
        };
      })
      .sort((a, b) => b.passages - a.passages);
  }
}
