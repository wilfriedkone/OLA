import { Body, Controller, Get, HttpCode, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, StaffAuth, StaffGuard, StaffRole, TokenService } from '../common/auth';
import { AppError, unauthorized } from '../common/errors';
import { verifyPin } from '../common/secrets';
import { ciPhone, paymentMethod, pin, uuid, vehicleType, ZodPipe } from '../common/validation';
import { CustomersService } from '../customers/customers.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { OtpService } from '../otp/otp.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RedemptionsService } from '../rewards/redemptions.service';
import { CreateOutcome, TransactionsService } from '../transactions/transactions.service';

const login = z.object({ deviceId: uuid, staffCode: z.string().trim().min(1).max(10), pin });
const lookup = z
  .object({ phone: ciPhone.optional(), qr: z.string().min(1).optional() })
  .refine((q) => q.phone || q.qr, 'Indiquez un numéro ou un QR code');
const otpForSignup = z.object({ phone: ciPhone });
const assistedSignup = z.object({
  phone: ciPhone,
  firstName: z.string().trim().min(1).max(50),
  lastName: z.string().trim().max(50).optional(),
  vehicleType,
  pin,
  otpCode: z.string().regex(/^\d{6}$/).optional(),
  termsAccepted: z.literal(true, { errorMap: () => ({ message: 'Les conditions doivent être acceptées' }) }),
  marketingConsent: z.boolean().default(false),
});
const txBase = z.object({
  customerId: uuid,
  vehicleId: uuid.optional(),
  productId: uuid,
  amountXof: z.number().int('Somme en FCFA entiers').positive('La somme doit être supérieure à 0').max(5_000_000),
});
const txCreate = txBase.extend({
  id: uuid,
  // Hors ligne, l'app ne connaît pas l'identifiant du client : elle envoie son numéro ou son QR.
  customerId: uuid.optional(),
  customerPhone: ciPhone.optional(),
  customerQr: z.string().min(1).optional(),
  customerPin: pin,
  paymentMethod: paymentMethod.optional(),
  receiptRef: z.string().max(40).optional(),
  nozzleId: uuid.optional(),
  occurredAt: z.coerce.date(),
  offline: z.boolean().default(false),
}).refine((t) => t.customerId || t.customerPhone || t.customerQr, 'Indiquez le client (customerId, customerPhone ou customerQr)');
const redeem = z.object({ customerId: uuid, rewardId: uuid, customerPin: pin });
const txSync = z.object({ items: z.array(txCreate).min(1).max(100) });

const ATTENDANT_ROLES: StaffRole[] = ['ATTENDANT', 'CASHIER', 'MANAGER'];

@Controller('staff')
export class StaffController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly customers: CustomersService,
    private readonly loyalty: LoyaltyService,
    private readonly otp: OtpService,
    private readonly transactions: TransactionsService,
    private readonly notifications: NotificationsService,
    private readonly redemptions: RedemptionsService,
  ) {}

  /** Connexion d'un pompiste sur un téléphone de la station (code personnel + PIN). */
  @Post('auth/login')
  @HttpCode(200)
  async login(@Body(new ZodPipe(login)) body: z.infer<typeof login>) {
    const device = await this.prisma.device.findFirst({
      where: { id: body.deviceId, active: true },
      include: { station: true },
    });
    if (!device || !device.station.active) throw unauthorized("Ce téléphone n'est pas enregistré pour la station.");

    const staff = await this.prisma.staffUser.findFirst({
      where: { organizationId: device.station.organizationId, staffCode: body.staffCode, active: true },
    });
    const ok = staff && ATTENDANT_ROLES.includes(staff.role) && (staff.stationId === device.stationId) && (await verifyPin(staff.pinHash, body.pin));
    if (!ok || !staff) throw unauthorized('Code ou PIN incorrect.');

    await this.prisma.device.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
    const claim: StaffAuth = {
      typ: 'staff',
      sub: staff.id,
      org: device.station.organizationId,
      station: device.stationId,
      device: device.id,
      role: staff.role,
    };
    return {
      accessToken: this.tokens.sign(claim),
      staff: { id: staff.id, firstName: staff.firstName, role: staff.role },
      station: { id: device.station.id, name: device.station.name },
    };
  }

  /** Données de travail mises en cache par l'app pour fonctionner hors ligne. */
  @Get('bootstrap')
  @UseGuards(StaffGuard)
  async bootstrap(@Auth() auth: StaffAuth) {
    const now = new Date();
    const [station, products, prices, nozzles, rules, settings, rewards] = await Promise.all([
      this.prisma.station.findUniqueOrThrow({ where: { id: auth.station }, select: { id: true, name: true } }),
      this.prisma.product.findMany({ where: { organizationId: auth.org, active: true }, orderBy: { sortOrder: 'asc' } }),
      this.prisma.productPrice.findMany({ where: { stationId: auth.station, validFrom: { lte: now } }, orderBy: { validFrom: 'desc' } }),
      this.prisma.nozzle.findMany({ where: { active: true, pump: { stationId: auth.station } }, include: { pump: true } }),
      this.prisma.loyaltyRule.findMany({ where: { organizationId: auth.org, active: true } }),
      this.loyalty.settings(auth.org),
      this.prisma.reward.findMany({ where: { organizationId: auth.org, active: true }, orderBy: { pointsCost: 'asc' } }),
    ]);
    const priceOf = (productId: string) => prices.find((p) => p.productId === productId)?.unitPriceXof ?? null;
    return {
      station,
      products: products.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        unit: p.unit,
        unitPriceXof: p.unit === 'LITER' ? priceOf(p.id) : null,
      })),
      nozzles: nozzles.map((n) => ({ id: n.id, pumpNumber: n.pump.number, label: n.label, productId: n.productId })),
      loyaltyRules: rules.map((r) => ({
        stationId: r.stationId,
        productId: r.productId,
        category: r.category,
        type: r.type,
        points: r.points,
        per: r.per,
        validFrom: r.validFrom,
        validTo: r.validTo,
      })),
      vehicleLiterCaps: settings.vehicleLiterCaps,
      requireOtpOnAssistedSignup: settings.requireOtpOnAssistedSignup,
      rewards: rewards.map((r) => ({ id: r.id, name: r.name, pointsCost: r.pointsCost })),
    };
  }

  @Get('customers/lookup')
  @UseGuards(StaffGuard)
  async lookup(@Auth() auth: StaffAuth, @Query(new ZodPipe(lookup)) q: z.infer<typeof lookup>) {
    const customer = await this.customers.findByPhoneOrQr(auth.org, q);
    return this.customers.summaryForStaff(customer);
  }

  @Post('customers/otp')
  @HttpCode(202)
  @UseGuards(StaffGuard)
  async signupOtp(@Auth() auth: StaffAuth, @Body(new ZodPipe(otpForSignup)) body: z.infer<typeof otpForSignup>) {
    // Numéro déjà inscrit : on le dit tout de suite, sans payer un SMS pour rien.
    const existing = await this.prisma.customer.findUnique({
      where: { organizationId_phone: { organizationId: auth.org, phone: body.phone } },
      select: { id: true },
    });
    if (existing) throw new AppError('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit. Recherchez le client.', 409);
    return this.otp.request(body.phone, 'ASSISTED_SIGNUP');
  }

  /** Inscription express à la pompe. Le PIN est tapé par le client lui-même. */
  @Post('customers')
  @UseGuards(StaffGuard)
  async assistedSignup(@Auth() auth: StaffAuth, @Body(new ZodPipe(assistedSignup)) body: z.infer<typeof assistedSignup>) {
    const settings = await this.loyalty.settings(auth.org);
    if (settings.requireOtpOnAssistedSignup) {
      if (!body.otpCode) throw new AppError('OTP_INVALID', 'Le code SMS reçu par le client est obligatoire.');
      await this.otp.verify(body.phone, ['ASSISTED_SIGNUP'], body.otpCode);
    }
    const customer = await this.customers.create({
      organizationId: auth.org,
      phone: body.phone,
      firstName: body.firstName,
      lastName: body.lastName,
      pin: body.pin,
      vehicleType: body.vehicleType,
      marketingConsent: body.marketingConsent,
      phoneVerified: settings.requireOtpOnAssistedSignup,
      signupChannel: 'ATTENDANT_APP',
      registeredById: auth.sub,
      registeredAtStationId: auth.station,
    });
    return this.customers.summaryForStaff(customer);
  }

  @Post('transactions/quote')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  async quote(@Auth() auth: StaffAuth, @Body(new ZodPipe(txBase)) body: z.infer<typeof txBase>) {
    return this.transactions.quote(auth, { ...body, occurredAt: new Date() });
  }

  /** Passage confirmé par le PIN du client. 201 = enregistré, 200 = déjà reçu (renvoi). */
  @Post('transactions')
  @UseGuards(StaffGuard)
  async create(@Auth() auth: StaffAuth, @Body(new ZodPipe(txCreate)) body: z.infer<typeof txCreate>, @Res({ passthrough: true }) res: Response) {
    const outcome = await this.transactions.create(auth, await this.withCustomerId(auth, body), body.offline);
    if (outcome.kind === 'rejected') {
      throw new AppError(outcome.code, outcome.message, undefined, outcome.details);
    }
    res.status(outcome.created ? 201 : 200);
    return outcome.result;
  }

  /** Remise d'un cadeau contre des points, confirmée par le PIN du client. Nécessite le réseau. */
  @Post('redemptions')
  @UseGuards(StaffGuard)
  async redeem(@Auth() auth: StaffAuth, @Body(new ZodPipe(redeem)) body: z.infer<typeof redeem>) {
    return this.redemptions.redeem(auth, body);
  }

  /** Envoi des passages saisis hors ligne. Un résultat par passage, dans le même ordre. */
  @Post('transactions/sync')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  async sync(@Auth() auth: StaffAuth, @Body(new ZodPipe(txSync)) body: z.infer<typeof txSync>) {
    const results = [];
    for (const item of body.items) {
      results.push(await this.syncOne(auth, item));
    }
    return { results };
  }

  /** Résout le client désigné par son numéro ou son QR (passages saisis hors ligne). */
  private async withCustomerId<T extends z.infer<typeof txCreate>>(auth: StaffAuth, tx: T): Promise<T & { customerId: string }> {
    if (tx.customerId) return { ...tx, customerId: tx.customerId };
    const customer = await this.customers.findByPhoneOrQr(auth.org, { phone: tx.customerPhone, qr: tx.customerQr });
    return { ...tx, customerId: customer.id };
  }

  private async syncOne(auth: StaffAuth, item: z.infer<typeof txCreate>) {
    let outcome: CreateOutcome;
    try {
      outcome = await this.transactions.create(auth, await this.withCustomerId(auth, item), true);
    } catch (e) {
      if (e instanceof AppError) {
        // Passage impossible à enregistrer (client inconnu, date invalide…) : l'app ne doit plus le renvoyer.
        return { id: item.id, status: 'REJECTED', error: { code: e.code, message: e.message } };
      }
      throw e;
    }
    if (outcome.kind === 'rejected') {
      // Le client est reparti en croyant avoir gagné ses points : on le prévient (une seule fois).
      if (outcome.stored && outcome.isNew) await this.notifications.offlineTransactionRejected(item.id);
      return { id: item.id, status: 'REJECTED', error: { code: outcome.code, message: outcome.message } };
    }
    return { id: item.id, status: outcome.created ? 'VALIDATED' : 'DUPLICATE', result: outcome.result };
  }
}
