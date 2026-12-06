import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AdminAuth, AdminGuard, Auth } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { qrPayload } from '../common/secrets';
import { uuid, ZodPipe } from '../common/validation';
import { formatPhone } from '../domain/phone';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';
import { audit, paged, pageQuery, period, periodQuery, stationScope } from './admin-common';

const txQuery = z.object({
  ...periodQuery,
  ...pageQuery,
  stationId: uuid.optional(),
  attendantId: uuid.optional(),
  productId: uuid.optional(),
  customerId: uuid.optional(),
  status: z.enum(['VALIDATED', 'REJECTED', 'CANCELLED']).optional(),
  q: z.string().trim().max(50).optional(),
});
const cancelBody = z.object({ reason: z.string().trim().min(3, 'Indiquez le motif de l’annulation.').max(300) });
const customerQuery = z.object({ ...pageQuery, q: z.string().trim().max(50).optional(), status: z.enum(['ACTIVE', 'BLOCKED']).optional() });
const statusBody = z.object({ status: z.enum(['ACTIVE', 'BLOCKED']), reason: z.string().trim().max(300).optional() });
const reviewQuery = z.object({
  ...periodQuery,
  ...pageQuery,
  stationId: uuid.optional(),
  attendantId: uuid.optional(),
  status: z.enum(['NEW', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED']).optional(),
  maxRating: z.coerce.number().int().min(1).max(5).optional(),
});
const reviewPatch = z.object({ status: z.enum(['NEW', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED']).optional(), internalNote: z.string().trim().max(1000).optional() });
const alertQuery = z.object({ ...pageQuery, stationId: uuid.optional(), status: z.enum(['OPEN', 'ACKNOWLEDGED', 'CLOSED']).optional() });
const alertPatch = z.object({ status: z.enum(['OPEN', 'ACKNOWLEDGED', 'CLOSED']) });

const ALERT_LABELS: Record<string, string> = {
  PIN_FAILED_REPEATED: 'Codes PIN faux répétés',
  OFFLINE_PIN_INVALID: 'Passage hors ligne avec un PIN faux',
  SELF_CREDIT_ATTEMPT: 'Pompiste qui tente de se créditer',
  VEHICLE_CAP_EXCEEDED: 'Quantité trop élevée pour le véhicule',
  DAILY_CAP_EXCEEDED: 'Plafond journalier dépassé',
  LATE_SYNC: 'Passage envoyé en retard (hors ligne)',
  RECONCILIATION_GAP: 'Écart avec les compteurs des pompes',
  CUSTOMER_CONCENTRATION: 'Pompiste qui crédite toujours les mêmes clients',
  LOW_RATING: 'Avis négatif',
};

const decimal = (d: Prisma.Decimal | null) => (d === null ? null : Number(d.toString()));
const fullName = (p: { firstName: string; lastName: string | null }) => [p.firstName, p.lastName].filter(Boolean).join(' ');

@Controller('admin')
@UseGuards(AdminGuard)
export class OperationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  // ---------------------------------------------------------------- Passages

  @Get('transactions')
  async transactions(@Auth() auth: AdminAuth, @Query(new ZodPipe(txQuery)) q: z.infer<typeof txQuery>) {
    const stationId = stationScope(auth, q.stationId);
    const { from, to } = period(q);
    const where: Prisma.TransactionWhereInput = {
      organizationId: auth.org,
      occurredAt: { gte: from, lt: to },
      ...(stationId ? { stationId } : {}),
      ...(q.attendantId ? { attendantId: q.attendantId } : {}),
      ...(q.productId ? { productId: q.productId } : {}),
      ...(q.customerId ? { customerId: q.customerId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { customer: { OR: [{ phone: { contains: q.q.replace(/\s/g, '') } }, { firstName: { contains: q.q, mode: 'insensitive' } }] } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
          attendant: { select: { firstName: true, lastName: true } },
          product: { select: { name: true } },
          station: { select: { name: true } },
        },
      }),
    ]);
    return paged(
      rows.map((t) => ({
        id: t.id,
        occurredAt: t.occurredAt,
        station: t.station.name,
        customer: { id: t.customer.id, name: fullName(t.customer), phone: formatPhone(t.customer.phone) },
        attendant: fullName(t.attendant),
        product: t.product.name,
        amountXof: t.amountXof,
        liters: decimal(t.liters),
        unitPriceXof: t.unitPriceXof,
        pointsAwarded: t.pointsAwarded,
        countsAsVisit: t.countsAsVisit,
        paymentMethod: t.paymentMethod,
        status: t.status,
        rejectionCode: t.rejectionCode,
        syncedLate: t.syncedLate,
        cancelReason: t.cancelReason,
      })),
      total,
      q.page,
      q.limit,
    );
  }

  /** Annulation par le gérant : passage CANCELLED, points retirés (écriture inverse), journal d'audit. */
  @Post('transactions/:id/cancel')
  async cancel(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(cancelBody)) body: z.infer<typeof cancelBody>) {
    return this.prisma.$transaction(async (db) => {
      const tx = await db.transaction.findFirst({ where: { id, organizationId: auth.org } });
      if (!tx) throw notFound('NOT_FOUND', 'Passage introuvable.');
      stationScope(auth, tx.stationId);
      if (tx.status !== 'VALIDATED') throw new AppError('VALIDATION_FAILED', 'Seul un passage validé peut être annulé.', HttpStatus.CONFLICT);

      await db.$queryRaw`SELECT id FROM "Customer" WHERE id = ${tx.customerId}::uuid FOR UPDATE`;
      const customer = await db.customer.findUniqueOrThrow({ where: { id: tx.customerId } });
      if (customer.pointsBalance < tx.pointsAwarded) {
        throw new AppError(
          'INSUFFICIENT_POINTS',
          `Le client a déjà dépensé une partie de ces points (solde ${customer.pointsBalance}, à retirer ${tx.pointsAwarded}). Corrigez son solde avant d'annuler.`,
          HttpStatus.CONFLICT,
        );
      }
      const newBalance = customer.pointsBalance - tx.pointsAwarded;
      if (tx.pointsAwarded > 0) {
        await db.pointsLedgerEntry.create({
          data: {
            organizationId: auth.org,
            customerId: customer.id,
            stationId: tx.stationId,
            type: 'REVERSAL',
            delta: -tx.pointsAwarded,
            balanceAfter: newBalance,
            transactionId: tx.id,
            createdById: auth.sub,
            reason: body.reason,
          },
        });
        await db.customer.update({ where: { id: customer.id }, data: { pointsBalance: newBalance } });
      }
      await db.transaction.update({ where: { id: tx.id }, data: { status: 'CANCELLED', cancelledById: auth.sub, cancelReason: body.reason } });
      await audit(db, auth, 'transaction.cancel', 'Transaction', tx.id, { status: tx.status, pointsAwarded: tx.pointsAwarded }, { status: 'CANCELLED', reason: body.reason, newBalance });
      return { id: tx.id, status: 'CANCELLED', pointsRemoved: tx.pointsAwarded, newBalance };
    });
  }

  // ---------------------------------------------------------------- Clients

  @Get('customers')
  async customers(@Auth() auth: AdminAuth, @Query(new ZodPipe(customerQuery)) q: z.infer<typeof customerQuery>) {
    const digits = q.q?.replace(/\D/g, '');
    const where: Prisma.CustomerWhereInput = {
      organizationId: auth.org,
      status: q.status ?? { not: 'DELETED' },
      ...(q.q
        ? {
            OR: [
              { firstName: { contains: q.q, mode: 'insensitive' } },
              { lastName: { contains: q.q, mode: 'insensitive' } },
              ...(digits ? [{ phone: { contains: digits } }] : []),
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    const ids = rows.map((r) => r.id);
    const [visits, last] = await Promise.all([
      this.prisma.transaction.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, status: 'VALIDATED', countsAsVisit: true }, _count: true }),
      this.prisma.transaction.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, status: 'VALIDATED' }, _max: { occurredAt: true } }),
    ]);
    return paged(
      rows.map((c) => ({
        id: c.id,
        name: fullName(c),
        phone: formatPhone(c.phone),
        status: c.status,
        pointsBalance: c.pointsBalance,
        visits: visits.find((v) => v.customerId === c.id)?._count ?? 0,
        lastVisit: last.find((v) => v.customerId === c.id)?._max.occurredAt ?? null,
        signupChannel: c.signupChannel,
        hasSmartphone: c.hasSmartphone,
        marketingConsent: c.marketingConsent,
        createdAt: c.createdAt,
      })),
      total,
      q.page,
      q.limit,
    );
  }

  @Get('customers/:id')
  async customer(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string) {
    const c = await this.prisma.customer.findFirst({
      where: { id, organizationId: auth.org, status: { not: 'DELETED' } },
      include: { vehicles: true, registeredBy: { select: { firstName: true, lastName: true } } },
    });
    if (!c) throw notFound('CUSTOMER_NOT_FOUND', 'Client introuvable.');
    const [tier, transactions, ledger, reviews, visits] = await Promise.all([
      this.loyalty.tier(auth.org, c.id),
      this.prisma.transaction.findMany({
        where: { customerId: c.id },
        orderBy: { occurredAt: 'desc' },
        take: 20,
        include: { product: { select: { name: true } }, attendant: { select: { firstName: true } } },
      }),
      this.prisma.pointsLedgerEntry.findMany({ where: { customerId: c.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.review.findMany({ where: { customerId: c.id }, orderBy: { createdAt: 'desc' }, take: 10, include: { attendant: { select: { firstName: true } } } }),
      this.prisma.transaction.count({ where: { customerId: c.id, status: 'VALIDATED', countsAsVisit: true } }),
    ]);
    return {
      id: c.id,
      name: fullName(c),
      firstName: c.firstName,
      lastName: c.lastName,
      phone: formatPhone(c.phone),
      email: c.email,
      status: c.status,
      pointsBalance: c.pointsBalance,
      tier,
      visits,
      qrPayload: qrPayload(c.qrToken),
      vehicles: c.vehicles.map((v) => ({ type: v.type, plate: v.plate })),
      signupChannel: c.signupChannel,
      registeredBy: c.registeredBy ? fullName(c.registeredBy) : null,
      hasSmartphone: c.hasSmartphone,
      phoneVerified: c.phoneVerified,
      marketingConsent: c.marketingConsent,
      pinLocked: c.pinLockedUntil !== null && c.pinLockedUntil > new Date(),
      createdAt: c.createdAt,
      transactions: transactions.map((t) => ({
        id: t.id,
        occurredAt: t.occurredAt,
        product: t.product.name,
        amountXof: t.amountXof,
        liters: decimal(t.liters),
        pointsAwarded: t.pointsAwarded,
        attendant: t.attendant.firstName,
        status: t.status,
      })),
      ledger: ledger.map((e) => ({ id: e.id, type: e.type, delta: e.delta, balanceAfter: e.balanceAfter, reason: e.reason, createdAt: e.createdAt })),
      reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, tags: r.tags, comment: r.comment, attendant: r.attendant?.firstName ?? null, status: r.status, createdAt: r.createdAt })),
    };
  }

  @Patch('customers/:id/status')
  async customerStatus(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(statusBody)) body: z.infer<typeof statusBody>) {
    const c = await this.prisma.customer.findFirst({ where: { id, organizationId: auth.org, status: { not: 'DELETED' } } });
    if (!c) throw notFound('CUSTOMER_NOT_FOUND', 'Client introuvable.');
    await this.prisma.customer.update({ where: { id }, data: { status: body.status, ...(body.status === 'ACTIVE' ? { pinFailedCount: 0, pinLockedUntil: null } : {}) } });
    await audit(this.prisma, auth, body.status === 'BLOCKED' ? 'customer.block' : 'customer.unblock', 'Customer', id, { status: c.status }, { status: body.status, reason: body.reason });
    return { id, status: body.status };
  }

  // ---------------------------------------------------------------- Avis

  @Get('reviews')
  async reviews(@Auth() auth: AdminAuth, @Query(new ZodPipe(reviewQuery)) q: z.infer<typeof reviewQuery>) {
    const stationId = stationScope(auth, q.stationId);
    const { from, to } = period({ from: q.from ?? '2000-01-01', to: q.to });
    const where: Prisma.ReviewWhereInput = {
      organizationId: auth.org,
      createdAt: { gte: from, lt: to },
      ...(stationId ? { stationId } : {}),
      ...(q.attendantId ? { attendantId: q.attendantId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.maxRating ? { rating: { lte: q.maxRating } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
          attendant: { select: { firstName: true, lastName: true } },
          handledBy: { select: { firstName: true } },
          transaction: { select: { occurredAt: true, amountXof: true, product: { select: { name: true } } } },
        },
      }),
    ]);
    return paged(
      rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        rating: r.rating,
        tags: r.tags,
        comment: r.comment,
        status: r.status,
        internalNote: r.internalNote,
        handledBy: r.handledBy?.firstName ?? null,
        attendant: r.attendant ? fullName(r.attendant) : null,
        customer: { id: r.customer.id, name: fullName(r.customer), phone: formatPhone(r.customer.phone) },
        passage: { occurredAt: r.transaction.occurredAt, product: r.transaction.product.name, amountXof: r.transaction.amountXof },
      })),
      total,
      q.page,
      q.limit,
    );
  }

  @Patch('reviews/:id')
  async updateReview(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(reviewPatch)) body: z.infer<typeof reviewPatch>) {
    const r = await this.prisma.review.findFirst({ where: { id, organizationId: auth.org } });
    if (!r) throw notFound('NOT_FOUND', 'Avis introuvable.');
    stationScope(auth, r.stationId);
    const updated = await this.prisma.review.update({
      where: { id },
      data: { ...(body.status ? { status: body.status } : {}), ...(body.internalNote !== undefined ? { internalNote: body.internalNote } : {}), handledById: auth.sub },
    });
    return { id, status: updated.status, internalNote: updated.internalNote };
  }

  // ---------------------------------------------------------------- Alertes

  @Get('alerts')
  async alerts(@Auth() auth: AdminAuth, @Query(new ZodPipe(alertQuery)) q: z.infer<typeof alertQuery>) {
    const stationId = stationScope(auth, q.stationId);
    const where: Prisma.FraudAlertWhereInput = {
      organizationId: auth.org,
      status: q.status ?? { in: ['OPEN', 'ACKNOWLEDGED'] },
      ...(stationId ? { stationId } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.fraudAlert.count({ where }),
      this.prisma.fraudAlert.findMany({ where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    const staffIds = [...new Set(rows.map((a) => a.staffId).filter(Boolean))] as string[];
    const customerIds = [...new Set(rows.map((a) => a.customerId).filter(Boolean))] as string[];
    const [staff, customers] = await Promise.all([
      this.prisma.staffUser.findMany({ where: { id: { in: staffIds } }, select: { id: true, firstName: true, lastName: true } }),
      this.prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, firstName: true, lastName: true, phone: true } }),
    ]);
    return paged(
      rows.map((a) => {
        const s = staff.find((x) => x.id === a.staffId);
        const c = customers.find((x) => x.id === a.customerId);
        return {
          id: a.id,
          createdAt: a.createdAt,
          type: a.type,
          label: ALERT_LABELS[a.type] ?? a.type,
          severity: a.severity,
          status: a.status,
          staff: s ? fullName(s) : null,
          customer: c ? { id: c.id, name: fullName(c), phone: formatPhone(c.phone) } : null,
          transactionId: a.transactionId,
          details: a.details,
        };
      }),
      total,
      q.page,
      q.limit,
    );
  }

  @Patch('alerts/:id')
  async updateAlert(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(alertPatch)) body: z.infer<typeof alertPatch>) {
    const a = await this.prisma.fraudAlert.findFirst({ where: { id, organizationId: auth.org } });
    if (!a) throw notFound('NOT_FOUND', 'Alerte introuvable.');
    stationScope(auth, a.stationId);
    await this.prisma.fraudAlert.update({ where: { id }, data: { status: body.status, handledById: auth.sub } });
    await audit(this.prisma, auth, 'alert.status', 'FraudAlert', id, { status: a.status }, { status: body.status });
    return { id, status: body.status };
  }
}
