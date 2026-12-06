import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AdminAuth, AdminGuard, Auth } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { uuid, ZodPipe } from '../common/validation';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';
import { audit, stationScope, targetStation } from './admin-common';

const stationQuery = z.object({ stationId: uuid.optional() });
const priceBody = z.object({
  stationId: uuid.optional(),
  productId: uuid,
  unitPriceXof: z.number().int('Prix en FCFA entiers').min(1, 'Prix invalide').max(100_000, 'Prix invalide'),
  validFrom: z.coerce.date().optional(),
});

const rewardBody = z.object({
  name: z.string().trim().min(2, 'Indiquez le nom du cadeau.').max(80),
  description: z.string().trim().max(300).nullish(),
  pointsCost: z.number().int().min(1, 'Le coût en points doit être positif.').max(1_000_000),
  stock: z.number().int().min(0).nullish(),
  maxPerCustomer: z.number().int().min(1).nullish(),
  minTierRank: z.number().int().min(1).max(10).nullish(),
  validFrom: z.coerce.date().nullish(),
  validTo: z.coerce.date().nullish(),
  active: z.boolean().default(true),
  stationId: uuid.nullish(),
});

const announcementBody = z.object({
  kind: z.enum(['OFFER', 'EVENT', 'NEWS']),
  title: z.string().trim().min(3, 'Indiquez un titre.').max(100),
  body: z.string().trim().min(3, 'Indiquez le texte.').max(1000),
  startsAt: z.coerce.date().nullish(),
  endsAt: z.coerce.date().nullish(),
  location: z.string().trim().max(150).nullish(),
  conditions: z.string().trim().max(300).nullish(),
  contact: z.string().trim().max(100).nullish(),
  targetTierRanks: z.array(z.number().int().min(1).max(10)).default([]),
  targetStationIds: z.array(uuid).default([]),
  hasClaimableGift: z.boolean().default(false),
});

const settingsBody = z
  .object({
    minVisitAmountXof: z.number().int().min(0).max(1_000_000),
    minHoursBetweenVisits: z.number().int().min(0).max(72),
    vehicleLiterCaps: z.record(z.enum(['MOTO', 'CAR', 'TAXI', 'MINIBUS', 'TRUCK', 'OTHER']), z.number().int().min(1).max(5000)),
    dailyLiterCapPerCustomer: z.number().int().min(1).max(10_000),
    pinMaxAttempts: z.number().int().min(1).max(10),
    pinLockMinutes: z.number().int().min(1).max(1440),
    lateSyncMinutes: z.number().int().min(1).max(10_080),
    tierWindowMonths: z.number().int().min(1).max(24),
    pointsExpiryMonths: z.number().int().min(1).max(60).nullable(),
    reviewWindowHours: z.number().int().min(1).max(720),
    lowRatingAlertThreshold: z.number().int().min(1).max(5),
    requireOtpOnAssistedSignup: z.boolean(),
  })
  .partial();

const ruleBody = z.object({
  category: z.enum(['FUEL', 'SHOP', 'SERVICE', 'GAS']).nullish(),
  productId: uuid.nullish(),
  stationId: uuid.nullish(),
  points: z.number().int().min(1).max(1000),
  per: z.number().int().min(1, 'La tranche doit être d’au moins 1 F.').max(1_000_000),
});

const tiersBody = z.object({
  tiers: z
    .array(z.object({ name: z.string().trim().min(1).max(30), minPoints: z.number().int().min(0), benefits: z.string().trim().max(300).nullish(), color: z.string().max(9).nullish() }))
    .min(1)
    .max(6),
});

@Controller('admin')
@UseGuards(AdminGuard)
export class ConfigurationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  // ---------------------------------------------------------------- Produits et prix du jour

  @Get('prices')
  async prices(@Auth() auth: AdminAuth, @Query(new ZodPipe(stationQuery)) q: z.infer<typeof stationQuery>) {
    const stationId = targetStation(auth, q.stationId);
    const now = new Date();
    const [products, history] = await Promise.all([
      this.prisma.product.findMany({ where: { organizationId: auth.org }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.productPrice.findMany({ where: { stationId }, orderBy: { validFrom: 'desc' }, take: 100 }),
    ]);
    const setters = await this.prisma.staffUser.findMany({ where: { id: { in: [...new Set(history.map((h) => h.setById))] } }, select: { id: true, firstName: true } });
    return products.map((p) => {
      const mine = history.filter((h) => h.productId === p.id);
      const current = mine.find((h) => h.validFrom <= now) ?? null;
      const upcoming = mine.filter((h) => h.validFrom > now);
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        unit: p.unit,
        active: p.active,
        currentPriceXof: current?.unitPriceXof ?? null,
        currentSince: current?.validFrom ?? null,
        upcoming: upcoming.map((u) => ({ unitPriceXof: u.unitPriceXof, validFrom: u.validFrom })),
        history: mine.slice(0, 10).map((h) => ({ unitPriceXof: h.unitPriceXof, validFrom: h.validFrom, setBy: setters.find((s) => s.id === h.setById)?.firstName ?? null })),
      };
    });
  }

  /** Nouveau prix au litre, applicable tout de suite ou à une date donnée. L'historique des passages ne change pas. */
  @Post('prices')
  async setPrice(@Auth() auth: AdminAuth, @Body(new ZodPipe(priceBody)) body: z.infer<typeof priceBody>) {
    const stationId = targetStation(auth, body.stationId);
    const product = await this.prisma.product.findFirst({ where: { id: body.productId, organizationId: auth.org } });
    if (!product) throw notFound('PRODUCT_NOT_FOUND', 'Produit introuvable.');
    if (product.unit !== 'LITER') throw new AppError('VALIDATION_FAILED', 'Seuls les carburants ont un prix au litre.');
    const price = await this.prisma.productPrice.create({
      data: { stationId, productId: product.id, unitPriceXof: body.unitPriceXof, validFrom: body.validFrom ?? new Date(), setById: auth.sub },
    });
    await audit(this.prisma, auth, 'price.set', 'ProductPrice', price.id, null, { product: product.name, unitPriceXof: price.unitPriceXof, validFrom: price.validFrom, stationId });
    return { id: price.id, productId: product.id, unitPriceXof: price.unitPriceXof, validFrom: price.validFrom };
  }

  // ---------------------------------------------------------------- Cadeaux

  @Get('rewards')
  async rewards(@Auth() auth: AdminAuth) {
    const rewards = await this.prisma.reward.findMany({ where: { organizationId: auth.org }, orderBy: [{ active: 'desc' }, { pointsCost: 'asc' }] });
    const counts = await this.prisma.redemption.groupBy({ by: ['rewardId'], where: { status: 'FULFILLED', rewardId: { in: rewards.map((r) => r.id) } }, _count: true });
    return rewards.map((r) => ({ ...r, redeemed: counts.find((c) => c.rewardId === r.id)?._count ?? 0 }));
  }

  @Post('rewards')
  async createReward(@Auth() auth: AdminAuth, @Body(new ZodPipe(rewardBody)) body: z.infer<typeof rewardBody>) {
    if (body.stationId) stationScope(auth, body.stationId);
    const r = await this.prisma.reward.create({ data: { ...body, organizationId: auth.org } });
    await audit(this.prisma, auth, 'reward.create', 'Reward', r.id, null, body);
    return r;
  }

  @Patch('rewards/:id')
  async updateReward(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(rewardBody.partial())) body: Partial<z.infer<typeof rewardBody>>) {
    const before = await this.prisma.reward.findFirst({ where: { id, organizationId: auth.org } });
    if (!before) throw notFound('NOT_FOUND', 'Cadeau introuvable.');
    const r = await this.prisma.reward.update({ where: { id }, data: body });
    await audit(this.prisma, auth, 'reward.update', 'Reward', id, before, body);
    return r;
  }

  // ---------------------------------------------------------------- Offres et événements

  @Get('announcements')
  async announcements(@Auth() auth: AdminAuth) {
    const rows = await this.prisma.announcement.findMany({
      where: { organizationId: auth.org },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: { _count: { select: { claims: true } } },
    });
    return rows.map(({ _count, ...a }) => ({ ...a, claims: _count.claims }));
  }

  @Post('announcements')
  async createAnnouncement(@Auth() auth: AdminAuth, @Body(new ZodPipe(announcementBody)) body: z.infer<typeof announcementBody>) {
    this.checkDates(body);
    const a = await this.prisma.announcement.create({ data: { ...body, organizationId: auth.org, status: 'DRAFT', createdById: auth.sub } });
    return a;
  }

  @Patch('announcements/:id')
  async updateAnnouncement(
    @Auth() auth: AdminAuth,
    @Param('id', new ZodPipe(uuid)) id: string,
    @Body(new ZodPipe(announcementBody.partial())) body: Partial<z.infer<typeof announcementBody>>,
  ) {
    const before = await this.prisma.announcement.findFirst({ where: { id, organizationId: auth.org } });
    if (!before) throw notFound('NOT_FOUND', 'Annonce introuvable.');
    this.checkDates({ startsAt: body.startsAt ?? before.startsAt, endsAt: body.endsAt ?? before.endsAt });
    return this.prisma.announcement.update({ where: { id }, data: body });
  }

  /** Publication immédiate ou programmée, retrait (archive). */
  @Post('announcements/:id/:action')
  async announcementAction(
    @Auth() auth: AdminAuth,
    @Param('id', new ZodPipe(uuid)) id: string,
    @Param('action', new ZodPipe(z.enum(['publish', 'schedule', 'archive']))) action: 'publish' | 'schedule' | 'archive',
    @Body(new ZodPipe(z.object({ publishAt: z.coerce.date().optional() }))) body: { publishAt?: Date },
  ) {
    const a = await this.prisma.announcement.findFirst({ where: { id, organizationId: auth.org } });
    if (!a) throw notFound('NOT_FOUND', 'Annonce introuvable.');
    const data =
      action === 'publish'
        ? { status: 'PUBLISHED' as const, publishAt: new Date() }
        : action === 'schedule'
          ? { status: 'PUBLISHED' as const, publishAt: body.publishAt ?? new Date() }
          : { status: 'ARCHIVED' as const };
    if (action === 'schedule' && (!body.publishAt || body.publishAt <= new Date())) {
      throw new AppError('VALIDATION_FAILED', 'Choisissez une date de publication dans le futur.');
    }
    const updated = await this.prisma.announcement.update({ where: { id }, data });
    await audit(this.prisma, auth, `announcement.${action}`, 'Announcement', id, { status: a.status }, data);
    // Envoi aux clients (push ou SMS selon leur consentement) : à brancher avec le fournisseur de notifications.
    return updated;
  }

  private checkDates(d: { startsAt?: Date | null; endsAt?: Date | null }) {
    if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) throw new AppError('VALIDATION_FAILED', 'La fin doit être après le début.');
  }

  // ---------------------------------------------------------------- Paramètres de fidélité

  @Get('loyalty')
  async loyaltyConfig(@Auth() auth: AdminAuth) {
    const [settings, rules, tiers, products] = await Promise.all([
      this.loyalty.settings(auth.org),
      this.prisma.loyaltyRule.findMany({ where: { organizationId: auth.org }, orderBy: [{ active: 'desc' }, { validFrom: 'desc' }] }),
      this.prisma.tier.findMany({ where: { organizationId: auth.org }, orderBy: { rank: 'asc' } }),
      this.prisma.product.findMany({ where: { organizationId: auth.org }, select: { id: true, name: true } }),
    ]);
    const raw = await this.prisma.loyaltySettings.findUnique({ where: { organizationId: auth.org } });
    return {
      settings: {
        ...settings,
        pointsExpiryMonths: raw?.pointsExpiryMonths ?? null,
        reviewWindowHours: raw?.reviewWindowHours ?? 72,
        lowRatingAlertThreshold: raw?.lowRatingAlertThreshold ?? 2,
      },
      rules: rules.map((r) => ({ ...r, productName: products.find((p) => p.id === r.productId)?.name ?? null })),
      tiers,
    };
  }

  @Put('loyalty/settings')
  async updateSettings(@Auth() auth: AdminAuth, @Body(new ZodPipe(settingsBody)) body: z.infer<typeof settingsBody>) {
    const before = await this.prisma.loyaltySettings.findUnique({ where: { organizationId: auth.org } });
    const data = { ...body, ...(body.vehicleLiterCaps ? { vehicleLiterCaps: body.vehicleLiterCaps as Prisma.InputJsonValue } : {}) };
    await this.prisma.loyaltySettings.upsert({
      where: { organizationId: auth.org },
      update: data,
      create: { organizationId: auth.org, vehicleLiterCaps: { MOTO: 15, CAR: 80, TAXI: 80, MINIBUS: 150, TRUCK: 600, OTHER: 100 }, ...data },
    });
    await audit(this.prisma, auth, 'loyalty.settings', 'LoyaltySettings', auth.org, before, body);
    return this.loyaltyConfig(auth);
  }

  /**
   * Nouvelle règle de points. L'ancienne règle du même périmètre est désactivée :
   * les passages déjà enregistrés gardent leurs points.
   */
  @Post('loyalty/rules')
  async createRule(@Auth() auth: AdminAuth, @Body(new ZodPipe(ruleBody)) body: z.infer<typeof ruleBody>) {
    if (!body.category && !body.productId) throw new AppError('VALIDATION_FAILED', 'Choisissez une catégorie ou un produit.');
    if (body.stationId) stationScope(auth, body.stationId);
    const now = new Date();
    const rule = await this.prisma.$transaction(async (db) => {
      const previous = await db.loyaltyRule.findMany({
        where: { organizationId: auth.org, active: true, category: body.category ?? null, productId: body.productId ?? null, stationId: body.stationId ?? null },
      });
      if (previous.length) {
        await db.loyaltyRule.updateMany({ where: { id: { in: previous.map((p) => p.id) } }, data: { active: false, validTo: now } });
      }
      const created = await db.loyaltyRule.create({
        data: {
          organizationId: auth.org,
          category: body.category ?? null,
          productId: body.productId ?? null,
          stationId: body.stationId ?? null,
          type: 'POINTS_PER_AMOUNT',
          points: body.points,
          per: body.per,
          validFrom: now,
        },
      });
      await audit(db, auth, 'loyalty.rule', 'LoyaltyRule', created.id, previous.map((p) => ({ points: p.points, per: p.per })), body);
      return created;
    });
    return rule;
  }

  @Patch('loyalty/rules/:id')
  async disableRule(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.object({ active: z.literal(false) }))) _body: { active: false }) {
    const r = await this.prisma.loyaltyRule.findFirst({ where: { id, organizationId: auth.org } });
    if (!r) throw notFound('NOT_FOUND', 'Règle introuvable.');
    await this.prisma.loyaltyRule.update({ where: { id }, data: { active: false, validTo: new Date() } });
    await audit(this.prisma, auth, 'loyalty.rule.disable', 'LoyaltyRule', id, { points: r.points, per: r.per }, { active: false });
    return { id, active: false };
  }

  /** Remplace la liste des niveaux (du plus bas au plus haut). Le premier niveau commence à 0 point. */
  @Put('loyalty/tiers')
  async updateTiers(@Auth() auth: AdminAuth, @Body(new ZodPipe(tiersBody)) body: z.infer<typeof tiersBody>) {
    const tiers = [...body.tiers].sort((a, b) => a.minPoints - b.minPoints);
    if (tiers[0].minPoints !== 0) throw new AppError('VALIDATION_FAILED', 'Le premier niveau doit commencer à 0 point.');
    if (new Set(tiers.map((t) => t.minPoints)).size !== tiers.length) throw new AppError('VALIDATION_FAILED', 'Deux niveaux ne peuvent pas avoir le même seuil.');
    const before = await this.prisma.tier.findMany({ where: { organizationId: auth.org } });
    await this.prisma.$transaction([
      this.prisma.tier.deleteMany({ where: { organizationId: auth.org } }),
      this.prisma.tier.createMany({
        data: tiers.map((t, i) => ({ organizationId: auth.org, name: t.name, rank: i + 1, minPoints: t.minPoints, benefits: t.benefits ?? null, color: t.color ?? null })),
      }),
    ]);
    await audit(this.prisma, auth, 'loyalty.tiers', 'Tier', null, before, tiers);
    return this.prisma.tier.findMany({ where: { organizationId: auth.org }, orderBy: { rank: 'asc' } });
  }
}
