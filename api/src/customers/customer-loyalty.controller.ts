import { Body, Controller, Get, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Auth, CustomerAuth, CustomerGuard } from '../common/auth';
import { AppError, unauthorized } from '../common/errors';
import { uuid, ZodPipe } from '../common/validation';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';

const REVIEW_TAGS = ['accueil', 'rapidite', 'proprete', 'prix', 'boutique', 'autre'] as const;
const review = z.object({
  transactionId: uuid,
  rating: z.number().int().min(1, 'Choisissez une note de 1 à 5').max(5, 'Choisissez une note de 1 à 5'),
  tags: z.array(z.enum(REVIEW_TAGS)).max(6).default([]),
  comment: z.string().trim().max(500, 'Commentaire trop long (500 caractères maximum)').optional(),
});
const announcementsQuery = z.object({ kind: z.enum(['OFFER', 'EVENT', 'NEWS']).optional() });

/** Cadeaux, offres, événements et avis, vus par le client. */
@Controller('customer')
@UseGuards(CustomerGuard)
export class CustomerLoyaltyController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  /** Tout le catalogue, avec pour chaque cadeau : disponible maintenant ? sinon, combien de points manquent. */
  @Get('rewards')
  async rewards(@Auth() auth: CustomerAuth) {
    const now = new Date();
    const [customer, tier, rewards] = await Promise.all([
      this.prisma.customer.findFirst({ where: { id: auth.sub, organizationId: auth.org }, select: { pointsBalance: true } }),
      this.loyalty.tier(auth.org, auth.sub, now),
      this.prisma.reward.findMany({
        where: {
          organizationId: auth.org,
          active: true,
          AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: now } }] }, { OR: [{ validTo: null }, { validTo: { gt: now } }] }],
        },
        orderBy: { pointsCost: 'asc' },
      }),
    ]);
    if (!customer) throw unauthorized();
    return rewards.map((r) => {
      const inStock = r.stock === null || r.stock > 0;
      const tierOk = r.minTierRank === null || tier.rank >= r.minTierRank;
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        imageUrl: r.imageUrl,
        pointsCost: r.pointsCost,
        available: inStock && tierOk && customer.pointsBalance >= r.pointsCost,
        pointsMissing: Math.max(r.pointsCost - customer.pointsBalance, 0),
        inStock,
        tierRequired: tierOk ? null : r.minTierRank,
      };
    });
  }

  /** Offres et événements publiés qui concernent le client (ciblage par niveau). */
  @Get('announcements')
  async announcements(@Auth() auth: CustomerAuth, @Query(new ZodPipe(announcementsQuery)) q: z.infer<typeof announcementsQuery>) {
    const now = new Date();
    const tier = await this.loyalty.tier(auth.org, auth.sub, now);
    const rows = await this.prisma.announcement.findMany({
      where: {
        organizationId: auth.org,
        status: 'PUBLISHED',
        kind: q.kind,
        AND: [
          { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          { OR: [{ targetTierRanks: { isEmpty: true } }, { targetTierRanks: { has: tier.rank } }] },
        ],
      },
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
      include: { claims: { where: { customerId: auth.sub }, select: { id: true } } },
    });
    return rows.map((a) => ({
      id: a.id,
      kind: a.kind,
      title: a.title,
      body: a.body,
      imageUrl: a.imageUrl,
      startsAt: a.startsAt,
      endsAt: a.endsAt,
      location: a.location,
      conditions: a.conditions,
      contact: a.contact,
      hasClaimableGift: a.hasClaimableGift,
      claimed: a.claims.length > 0,
      reservedForTiers: a.targetTierRanks,
    }));
  }

  /** Avis privé sur un passage : une fois par passage, dans le délai prévu. Note basse → alerte au gérant. */
  @Post('reviews')
  async createReview(@Auth() auth: CustomerAuth, @Body(new ZodPipe(review)) body: z.infer<typeof review>) {
    const tx = await this.prisma.transaction.findFirst({
      where: { id: body.transactionId, customerId: auth.sub, organizationId: auth.org, status: 'VALIDATED' },
      include: { review: { select: { id: true } } },
    });
    if (!tx) throw new AppError('REVIEW_NOT_ALLOWED', 'Passage introuvable.', HttpStatus.NOT_FOUND);
    if (tx.review) throw new AppError('REVIEW_NOT_ALLOWED', 'Vous avez déjà donné votre avis sur ce passage.', HttpStatus.CONFLICT);

    const settings = await this.prisma.loyaltySettings.findUnique({ where: { organizationId: auth.org } });
    const windowHours = settings?.reviewWindowHours ?? 72;
    if (Date.now() - tx.occurredAt.getTime() > windowHours * 3_600_000) {
      throw new AppError('REVIEW_NOT_ALLOWED', `Le délai pour noter ce passage est dépassé (${windowHours} h).`);
    }

    const created = await this.prisma.review.create({
      data: {
        organizationId: auth.org,
        stationId: tx.stationId,
        customerId: auth.sub,
        transactionId: tx.id,
        attendantId: tx.attendantId,
        rating: body.rating,
        tags: body.tags,
        comment: body.comment || null,
      },
    });
    if (body.rating <= (settings?.lowRatingAlertThreshold ?? 2)) {
      await this.prisma.fraudAlert.create({
        data: {
          organizationId: auth.org,
          stationId: tx.stationId,
          type: 'LOW_RATING',
          severity: 'WARNING',
          staffId: tx.attendantId,
          customerId: auth.sub,
          transactionId: tx.id,
          details: { reviewId: created.id, rating: body.rating, tags: body.tags },
        },
      });
    }
    return { id: created.id, rating: created.rating, status: created.status };
  }
}
