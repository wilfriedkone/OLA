import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AlertSeverity,
  Customer,
  FraudAlertType,
  PaymentMethod,
  Prisma,
  Product,
  Transaction,
  Vehicle,
} from '@prisma/client';
import { StaffAuth } from '../common/auth';
import { config } from '../common/config';
import { AppError, ErrorCode, notFound } from '../common/errors';
import { verifyPin } from '../common/secrets';
import { BlockingCode, ControlInput, countsAsVisit, isLateSync, runBlockingControls } from '../domain/controls';
import { centilitersForAmount, centilitersToDecimalString, decimalToCentiliters } from '../domain/money';
import { isPinLocked, nextPinState } from '../domain/pin';
import { pointsForAmount, selectRule } from '../domain/points';
import { LoyaltyService, OrgSettings } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

export interface TransactionInput {
  id: string;
  customerId: string;
  vehicleId?: string;
  productId: string;
  amountXof: number;
  customerPin: string;
  paymentMethod?: PaymentMethod;
  receiptRef?: string;
  nozzleId?: string;
  occurredAt: Date;
}

export interface TransactionResult {
  id: string;
  status: 'VALIDATED';
  productName: string;
  amountXof: number;
  liters: number | null;
  unitPriceXof: number | null;
  pointsAwarded: number;
  countsAsVisit: boolean;
  newBalance: number;
  syncedLate: boolean;
  tierUp: string | null;
  unlockedRewards: { id: string; name: string; pointsCost: number }[];
}

export type CreateOutcome =
  | { kind: 'validated'; created: boolean; result: TransactionResult }
  | { kind: 'rejected'; stored: boolean; isNew: boolean; code: ErrorCode; message: string; details?: Record<string, unknown> };

const MESSAGES: Record<BlockingCode | 'PIN_INVALID' | 'PIN_LOCKED', string> = {
  CUSTOMER_INACTIVE: "Ce compte client est bloqué. Adressez le client au gérant.",
  SELF_CREDIT_FORBIDDEN: 'Vous ne pouvez pas créditer ce numéro (le vôtre ou celui d’un proche déclaré).',
  PRICE_MISSING: "Aucun prix du jour n'est configuré pour ce produit. Prévenez le gérant.",
  VEHICLE_CAP_EXCEEDED: 'Quantité trop élevée pour ce type de véhicule. Vérifiez la somme saisie.',
  DAILY_CAP_EXCEEDED: 'Ce client a atteint le plafond de litres de la journée.',
  PIN_INVALID: 'Code PIN incorrect.',
  PIN_LOCKED: 'Trop de codes faux : le compte du client est bloqué quelques minutes.',
};

const ALERTS: Partial<Record<BlockingCode, { type: FraudAlertType; severity: AlertSeverity }>> = {
  SELF_CREDIT_FORBIDDEN: { type: 'SELF_CREDIT_ATTEMPT', severity: 'CRITICAL' },
  VEHICLE_CAP_EXCEEDED: { type: 'VEHICLE_CAP_EXCEEDED', severity: 'WARNING' },
  DAILY_CAP_EXCEEDED: { type: 'DAILY_CAP_EXCEEDED', severity: 'WARNING' },
};

interface Prepared {
  settings: OrgSettings;
  customer: Customer;
  product: Product;
  vehicle: Vehicle | null;
  unitPriceXof: number | null;
  centiliters: number | null;
  points: number;
  visit: boolean;
  controls: ControlInput;
}

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  /** Récapitulatif montré au client avant le PIN : rien n'est enregistré. */
  async quote(staff: StaffAuth, input: Omit<TransactionInput, 'id' | 'customerPin'>) {
    const p = await this.prepare(this.prisma, staff, input);
    const check = runBlockingControls(p.controls, p.settings);
    return {
      amountXof: input.amountXof,
      liters: p.centiliters === null ? null : p.centiliters / 100,
      unitPriceXof: p.unitPriceXof,
      points: p.points,
      countsAsVisit: p.visit,
      warnings: check.ok ? [] : [check.code],
    };
  }

  /**
   * Enregistre un passage confirmé par le PIN du client.
   * - Idempotent : le même `id` renvoyé après une coupure ne crée pas de doublon.
   * - `offline` : passage saisi hors ligne. En cas de refus, il est conservé en REJECTED
   *   (pour que l'app arrête de le renvoyer et que le gérant le voie).
   */
  async create(staff: StaffAuth, input: TransactionInput, offline: boolean, now = new Date()): Promise<CreateOutcome> {
    this.checkOccurredAt(input.occurredAt, now);
    const existing = await this.existing(staff, input);
    if (existing) return existing;

    try {
      return await this.prisma.$transaction(async (db) => {
        // Verrou sur la ligne du client : deux passages simultanés ne peuvent pas fausser le solde.
        await db.$queryRaw`SELECT id FROM "Customer" WHERE id = ${input.customerId}::uuid AND "organizationId" = ${staff.org}::uuid FOR UPDATE`;

        const p = await this.prepare(db, staff, input);
        const reject = (code: BlockingCode | 'PIN_INVALID' | 'PIN_LOCKED', details?: Record<string, unknown>) =>
          this.reject(db, staff, input, p, offline, now, code, details);

        // 1. Client actif, pompiste qui ne se crédite pas lui-même.
        const identity = runBlockingControls({ ...p.controls, isFuel: false }, p.settings);
        if (!identity.ok) return reject(identity.code, identity.details);

        // 2. PIN du client.
        const lock = { failedCount: p.customer.pinFailedCount, lockedUntil: p.customer.pinLockedUntil };
        if (isPinLocked(lock, now)) return reject('PIN_LOCKED', { lockedUntil: lock.lockedUntil });
        const pinOk = await verifyPin(p.customer.pinHash, input.customerPin);
        const next = nextPinState(lock, pinOk, now, p.settings);
        if (next.failedCount !== lock.failedCount || next.lockedUntil?.getTime() !== lock.lockedUntil?.getTime()) {
          await db.customer.update({
            where: { id: p.customer.id },
            data: { pinFailedCount: next.failedCount, pinLockedUntil: next.lockedUntil },
          });
        }
        if (!pinOk) {
          if (next.justLocked) {
            await this.alert(db, staff, 'PIN_FAILED_REPEATED', 'WARNING', { customerId: p.customer.id }, { lockedUntil: next.lockedUntil });
          }
          if (offline) {
            await this.alert(db, staff, 'OFFLINE_PIN_INVALID', 'WARNING', { customerId: p.customer.id, transactionId: input.id }, {});
          }
          const attemptsLeft = next.justLocked ? 0 : p.settings.pinMaxAttempts - next.failedCount;
          return reject(next.justLocked ? 'PIN_LOCKED' : 'PIN_INVALID', { attemptsLeft, lockedUntil: next.lockedUntil });
        }

        // 3. Prix, plafonds véhicule et journalier.
        const limits = runBlockingControls(p.controls, p.settings);
        if (!limits.ok) return reject(limits.code, limits.details);

        // 4. Enregistrement.
        return { kind: 'validated' as const, created: true, result: await this.write(db, staff, input, p, now) };
      });
    } catch (e) {
      // Deux envois simultanés du même passage : le second relit le premier.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.existing(staff, input);
        if (again) return again;
      }
      throw e;
    }
  }

  // ---------------------------------------------------------------------------

  private async prepare(db: Db, staff: StaffAuth, input: Omit<TransactionInput, 'id' | 'customerPin'>): Promise<Prepared> {
    const settings = await this.loyalty.settings(staff.org, db);
    const customer = await db.customer.findFirst({ where: { id: input.customerId, organizationId: staff.org } });
    if (!customer || customer.status === 'DELETED') throw notFound('CUSTOMER_NOT_FOUND', 'Client introuvable.');

    const product = await db.product.findFirst({ where: { id: input.productId, organizationId: staff.org, active: true } });
    if (!product) throw new AppError('PRODUCT_NOT_FOUND', 'Produit introuvable ou désactivé.');

    const isFuel = product.unit === 'LITER';
    let unitPriceXof: number | null = null;
    let centiliters: number | null = null;
    if (isFuel) {
      const price = await db.productPrice.findFirst({
        where: { stationId: staff.station, productId: product.id, validFrom: { lte: input.occurredAt } },
        orderBy: { validFrom: 'desc' },
      });
      if (price) {
        unitPriceXof = price.unitPriceXof;
        centiliters = centilitersForAmount(input.amountXof, price.unitPriceXof);
      }
    }

    const vehicle = input.vehicleId
      ? await db.vehicle.findFirst({ where: { id: input.vehicleId, customerId: customer.id } })
      : await db.vehicle.findFirst({ where: { customerId: customer.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });

    const attendant = await db.staffUser.findUniqueOrThrow({ where: { id: staff.sub }, include: { blockedPhones: true } });

    // Abidjan est à UTC+0 toute l'année : la journée locale = la journée UTC.
    const dayStart = new Date(Date.UTC(input.occurredAt.getUTCFullYear(), input.occurredAt.getUTCMonth(), input.occurredAt.getUTCDate()));
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const today = await db.transaction.aggregate({
      where: { customerId: customer.id, status: 'VALIDATED', occurredAt: { gte: dayStart, lt: dayEnd } },
      _sum: { liters: true },
    });

    const rules = await db.loyaltyRule.findMany({ where: { organizationId: staff.org, active: true } });
    const rule = selectRule(
      rules.map((r) => ({ ...r, per: r.per })),
      { stationId: staff.station, productId: product.id, category: product.category, at: input.occurredAt },
    );

    const lastVisit = await db.transaction.findFirst({
      where: { customerId: customer.id, status: 'VALIDATED', countsAsVisit: true, occurredAt: { lte: input.occurredAt } },
      orderBy: { occurredAt: 'desc' },
      select: { occurredAt: true },
    });

    return {
      settings,
      customer,
      product,
      vehicle,
      unitPriceXof,
      centiliters,
      points: pointsForAmount(input.amountXof, rule),
      visit: countsAsVisit(input.amountXof, lastVisit?.occurredAt ?? null, input.occurredAt, settings),
      controls: {
        customerStatus: customer.status,
        customerPhone: customer.phone,
        attendantBlockedPhones: [attendant.phone, ...attendant.blockedPhones.map((b) => b.phone)],
        isFuel,
        unitPriceXof,
        centiliters,
        centilitersToday: today._sum.liters ? decimalToCentiliters(today._sum.liters.toString()) : 0,
        vehicleType: vehicle?.type ?? null,
      },
    };
  }

  private async write(db: Prisma.TransactionClient, staff: StaffAuth, input: TransactionInput, p: Prepared, now: Date): Promise<TransactionResult> {
    const tierBefore = await this.loyalty.tier(staff.org, p.customer.id, now, db);
    const shift = await db.shift.findFirst({ where: { attendantId: staff.sub, stationId: staff.station, status: 'OPEN' }, select: { id: true } });
    const syncedLate = isLateSync(input.occurredAt, now, p.settings.lateSyncMinutes);

    await db.transaction.create({
      data: {
        id: input.id,
        organizationId: staff.org,
        stationId: staff.station,
        customerId: p.customer.id,
        vehicleId: p.vehicle?.id,
        attendantId: staff.sub,
        deviceId: staff.device,
        shiftId: shift?.id,
        productId: p.product.id,
        amountXof: input.amountXof,
        liters: p.centiliters === null ? null : centilitersToDecimalString(p.centiliters),
        unitPriceXof: p.unitPriceXof,
        paymentMethod: input.paymentMethod ?? 'UNKNOWN',
        receiptRef: input.receiptRef,
        source: 'ATTENDANT_APP',
        confirmation: 'CUSTOMER_PIN',
        occurredAt: input.occurredAt,
        receivedAt: now,
        syncedLate,
        status: 'VALIDATED',
        countsAsVisit: p.visit,
        pointsAwarded: p.points,
      },
    });

    const oldBalance = p.customer.pointsBalance;
    const newBalance = oldBalance + p.points;
    if (p.points > 0) {
      await db.pointsLedgerEntry.create({
        data: {
          organizationId: staff.org,
          customerId: p.customer.id,
          stationId: staff.station,
          type: 'EARN',
          delta: p.points,
          balanceAfter: newBalance,
          transactionId: input.id,
        },
      });
      await db.customer.update({ where: { id: p.customer.id }, data: { pointsBalance: newBalance } });
    }
    if (syncedLate) {
      await this.alert(db, staff, 'LATE_SYNC', 'INFO', { customerId: p.customer.id, transactionId: input.id }, {
        occurredAt: input.occurredAt,
        receivedAt: now,
      });
    }

    const tierAfter = p.points > 0 ? await this.loyalty.tier(staff.org, p.customer.id, now, db) : tierBefore;
    const unlocked =
      p.points > 0
        ? await db.reward.findMany({
            where: { organizationId: staff.org, active: true, pointsCost: { gt: oldBalance, lte: newBalance } },
            select: { id: true, name: true, pointsCost: true },
            orderBy: { pointsCost: 'asc' },
          })
        : [];

    return {
      id: input.id,
      status: 'VALIDATED',
      productName: p.product.name,
      amountXof: input.amountXof,
      liters: p.centiliters === null ? null : p.centiliters / 100,
      unitPriceXof: p.unitPriceXof,
      pointsAwarded: p.points,
      countsAsVisit: p.visit,
      newBalance,
      syncedLate,
      tierUp: tierAfter.rank > tierBefore.rank ? tierAfter.current : null,
      unlockedRewards: unlocked,
    };
  }

  private async reject(
    db: Prisma.TransactionClient,
    staff: StaffAuth,
    input: TransactionInput,
    p: Prepared,
    offline: boolean,
    now: Date,
    code: BlockingCode | 'PIN_INVALID' | 'PIN_LOCKED',
    details?: Record<string, unknown>,
  ): Promise<CreateOutcome> {
    const alert = ALERTS[code as BlockingCode];
    if (alert) {
      await this.alert(db, staff, alert.type, alert.severity, { customerId: p.customer.id }, { code, amountXof: input.amountXof, ...details });
    }
    if (offline) {
      await db.transaction.create({
        data: {
          id: input.id,
          organizationId: staff.org,
          stationId: staff.station,
          customerId: p.customer.id,
          vehicleId: p.vehicle?.id,
          attendantId: staff.sub,
          deviceId: staff.device,
          productId: p.product.id,
          amountXof: input.amountXof,
          liters: p.centiliters === null ? null : centilitersToDecimalString(p.centiliters),
          unitPriceXof: p.unitPriceXof,
          paymentMethod: input.paymentMethod ?? 'UNKNOWN',
          receiptRef: input.receiptRef,
          source: 'ATTENDANT_APP',
          confirmation: 'CUSTOMER_PIN',
          occurredAt: input.occurredAt,
          receivedAt: now,
          syncedLate: isLateSync(input.occurredAt, now, p.settings.lateSyncMinutes),
          status: 'REJECTED',
          rejectionCode: code,
          countsAsVisit: false,
          pointsAwarded: 0,
        },
      });
    }
    let message = MESSAGES[code];
    if (code === 'PIN_INVALID' && typeof details?.attemptsLeft === 'number') {
      message = `${message} Il reste ${details.attemptsLeft} essai(s).`;
    }
    return { kind: 'rejected', stored: offline, isNew: true, code, message, details };
  }

  private async alert(
    db: Prisma.TransactionClient,
    staff: StaffAuth,
    type: FraudAlertType,
    severity: AlertSeverity,
    refs: { customerId?: string; transactionId?: string },
    details: Record<string, unknown>,
  ): Promise<void> {
    await db.fraudAlert.create({
      data: {
        organizationId: staff.org,
        stationId: staff.station,
        type,
        severity,
        staffId: staff.sub,
        customerId: refs.customerId,
        transactionId: refs.transactionId,
        details: details as Prisma.InputJsonValue,
      },
    });
  }

  /** Passage déjà reçu avec cet identifiant (renvoi après coupure réseau). */
  private async existing(staff: StaffAuth, input: TransactionInput): Promise<CreateOutcome | null> {
    const tx = await this.prisma.transaction.findUnique({
      where: { id: input.id },
      include: { customer: true, product: true },
    });
    if (!tx) return null;
    if (tx.organizationId !== staff.org || tx.customerId !== input.customerId || tx.amountXof !== input.amountXof) {
      throw new AppError('TRANSACTION_ID_CONFLICT', 'Cet identifiant de passage est déjà utilisé pour un autre passage.', HttpStatus.CONFLICT);
    }
    if (tx.status === 'VALIDATED') {
      return { kind: 'validated', created: false, result: resultFromStored(tx, tx.product.name, tx.customer.pointsBalance) };
    }
    const code = (tx.rejectionCode ?? 'PIN_INVALID') as ErrorCode;
    return { kind: 'rejected', stored: true, isNew: false, code, message: MESSAGES[code as BlockingCode] ?? 'Passage refusé.' };
  }

  private checkOccurredAt(occurredAt: Date, now: Date): void {
    if (occurredAt.getTime() > now.getTime() + config.maxClockSkewMinutes * 60_000) {
      throw new AppError('OCCURRED_AT_INVALID', "L'heure du passage est dans le futur. Vérifiez l'heure du téléphone.");
    }
    if (occurredAt.getTime() < now.getTime() - config.maxOfflineAgeDays * 86_400_000) {
      throw new AppError('OCCURRED_AT_INVALID', `Passage trop ancien (plus de ${config.maxOfflineAgeDays} jours).`);
    }
  }
}

function resultFromStored(tx: Transaction, productName: string, balance: number): TransactionResult {
  return {
    id: tx.id,
    status: 'VALIDATED',
    productName,
    amountXof: tx.amountXof,
    liters: tx.liters === null ? null : Number(tx.liters.toString()),
    unitPriceXof: tx.unitPriceXof,
    pointsAwarded: tx.pointsAwarded,
    countsAsVisit: tx.countsAsVisit,
    newBalance: balance,
    syncedLate: tx.syncedLate,
    tierUp: null,
    unlockedRewards: [],
  };
}
