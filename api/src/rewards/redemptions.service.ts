import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StaffAuth } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { checkCustomerPin } from '../customers/pin-check';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';

export interface RedemptionResult {
  redemptionId: string;
  rewardName: string;
  pointsSpent: number;
  newBalance: number;
}

/**
 * Remise d'un cadeau à la station contre des points, confirmée par le PIN du client.
 * Toujours en ligne : hors ligne, deux téléphones pourraient dépenser les mêmes points.
 */
@Injectable()
export class RedemptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  async redeem(staff: StaffAuth, input: { customerId: string; rewardId: string; customerPin: string }, now = new Date()): Promise<RedemptionResult> {
    // Les erreurs de PIN doivent être enregistrées (compteur, blocage) : la transaction renvoie l'erreur au lieu de la lever.
    const outcome = await this.prisma.$transaction(async (db) => {
      await db.$queryRaw`SELECT id FROM "Customer" WHERE id = ${input.customerId}::uuid AND "organizationId" = ${staff.org}::uuid FOR UPDATE`;
      const customer = await db.customer.findFirst({ where: { id: input.customerId, organizationId: staff.org } });
      if (!customer || customer.status === 'DELETED') throw notFound('CUSTOMER_NOT_FOUND', 'Client introuvable.');
      if (customer.status !== 'ACTIVE') throw new AppError('CUSTOMER_INACTIVE', 'Ce compte client est bloqué. Adressez le client au gérant.');

      // Un pompiste ne se remet pas de cadeau à lui-même (ni à un proche déclaré).
      const attendant = await db.staffUser.findUniqueOrThrow({ where: { id: staff.sub }, include: { blockedPhones: true } });
      if ([attendant.phone, ...attendant.blockedPhones.map((b) => b.phone)].includes(customer.phone)) {
        await db.fraudAlert.create({
          data: {
            organizationId: staff.org,
            stationId: staff.station,
            type: 'SELF_CREDIT_ATTEMPT',
            severity: 'CRITICAL',
            staffId: staff.sub,
            customerId: customer.id,
            details: { action: 'redemption', rewardId: input.rewardId },
          },
        });
        return { error: new AppError('SELF_CREDIT_FORBIDDEN', 'Vous ne pouvez pas remettre un cadeau à ce numéro (le vôtre ou celui d’un proche déclaré).') };
      }

      const reward = await db.reward.findFirst({ where: { id: input.rewardId, organizationId: staff.org, active: true } });
      const inPeriod = reward && (!reward.validFrom || reward.validFrom <= now) && (!reward.validTo || reward.validTo > now);
      const forStation = reward && (!reward.stationId || reward.stationId === staff.station);
      if (!reward || !inPeriod || !forStation) throw new AppError('REWARD_UNAVAILABLE', "Ce cadeau n'est pas disponible dans cette station.");
      if (reward.stock !== null && reward.stock <= 0) throw new AppError('REWARD_UNAVAILABLE', 'Ce cadeau est épuisé. Prévenez le gérant.');
      if (reward.minTierRank !== null) {
        const tier = await this.loyalty.tier(staff.org, customer.id, now, db);
        if (tier.rank < reward.minTierRank) throw new AppError('REWARD_UNAVAILABLE', "Ce cadeau est réservé à un niveau que le client n'a pas encore.");
      }
      if (reward.maxPerCustomer !== null) {
        const already = await db.redemption.count({ where: { rewardId: reward.id, customerId: customer.id, status: 'FULFILLED' } });
        if (already >= reward.maxPerCustomer) {
          throw new AppError('REWARD_UNAVAILABLE', `Ce client a déjà reçu ce cadeau ${already} fois (maximum ${reward.maxPerCustomer}).`);
        }
      }
      if (customer.pointsBalance < reward.pointsCost) {
        throw new AppError('INSUFFICIENT_POINTS', `Il manque ${reward.pointsCost - customer.pointsBalance} points au client pour ce cadeau.`, undefined, {
          pointsBalance: customer.pointsBalance,
          pointsCost: reward.pointsCost,
        });
      }

      const settings = await this.loyalty.settings(staff.org, db);
      const pin = await checkCustomerPin(db, staff, customer, input.customerPin, settings, now);
      if (!pin.ok) {
        const message =
          pin.code === 'PIN_LOCKED'
            ? 'Trop de codes faux : le compte du client est bloqué quelques minutes.'
            : `Code PIN incorrect. Il reste ${pin.details.attemptsLeft} essai(s).`;
        return { error: new AppError(pin.code, message, undefined, pin.details) };
      }

      const newBalance = customer.pointsBalance - reward.pointsCost;
      const redemption = await db.redemption.create({
        data: { rewardId: reward.id, customerId: customer.id, stationId: staff.station, staffId: staff.sub, pointsSpent: reward.pointsCost },
      });
      await db.pointsLedgerEntry.create({
        data: {
          organizationId: staff.org,
          customerId: customer.id,
          stationId: staff.station,
          type: 'REDEEM',
          delta: -reward.pointsCost,
          balanceAfter: newBalance,
          redemptionId: redemption.id,
          createdById: staff.sub,
          reason: reward.name,
        },
      });
      await db.customer.update({ where: { id: customer.id }, data: { pointsBalance: newBalance } });
      if (reward.stock !== null) await db.reward.update({ where: { id: reward.id }, data: { stock: { decrement: 1 } } });
      await db.auditLog.create({
        data: {
          organizationId: staff.org,
          actorType: 'STAFF',
          actorId: staff.sub,
          action: 'reward.redeem',
          entityType: 'Redemption',
          entityId: redemption.id,
          after: { rewardId: reward.id, customerId: customer.id, pointsSpent: reward.pointsCost, newBalance } as Prisma.InputJsonValue,
          deviceId: staff.device,
        },
      });
      return { result: { redemptionId: redemption.id, rewardName: reward.name, pointsSpent: reward.pointsCost, newBalance } };
    });

    if ('error' in outcome && outcome.error) throw outcome.error;
    return (outcome as { result: RedemptionResult }).result;
  }
}
