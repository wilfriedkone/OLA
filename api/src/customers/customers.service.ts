import { HttpStatus, Injectable } from '@nestjs/common';
import { Customer, Prisma, SignupChannel, Vehicle } from '@prisma/client';
import { AppError, notFound } from '../common/errors';
import { generateQrToken, hashPin, qrPayload, qrTokenFromPayload } from '../common/secrets';
import { VehicleType } from '../domain/controls';
import { maskPhone } from '../domain/phone';
import { pinProblem } from '../domain/pin';
import { LoyaltyService, TierInfo } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';

export interface NewCustomer {
  organizationId: string;
  phone: string;
  firstName: string;
  lastName?: string;
  pin: string;
  vehicleType?: VehicleType;
  marketingConsent: boolean;
  phoneVerified: boolean;
  signupChannel: SignupChannel;
  registeredById?: string;
  registeredAtStationId?: string;
}

const PIN_MESSAGES = {
  FORMAT: 'Le code PIN doit contenir 4 chiffres.',
  REPEATED: 'Code trop simple : évitez 4 fois le même chiffre.',
  SEQUENCE: 'Code trop simple : évitez les suites comme 1234.',
  PHONE_SUFFIX: 'Code trop simple : évitez la fin de votre numéro.',
} as const;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyService,
  ) {}

  async create(input: NewCustomer): Promise<Customer & { vehicles: Vehicle[] }> {
    const problem = pinProblem(input.pin, input.phone);
    if (problem) throw new AppError('PIN_TOO_WEAK', PIN_MESSAGES[problem]);

    const existing = await this.prisma.customer.findUnique({
      where: { organizationId_phone: { organizationId: input.organizationId, phone: input.phone } },
    });
    if (existing) {
      throw new AppError('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit.', HttpStatus.CONFLICT);
    }

    const now = new Date();
    try {
      return await this.prisma.customer.create({
        data: {
          organizationId: input.organizationId,
          phone: input.phone,
          firstName: input.firstName.trim(),
          lastName: input.lastName?.trim() || null,
          qrToken: generateQrToken(),
          pinHash: await hashPin(input.pin),
          phoneVerified: input.phoneVerified,
          hasSmartphone: input.signupChannel === SignupChannel.CUSTOMER_APP,
          preferredChannel: input.signupChannel === SignupChannel.CUSTOMER_APP ? 'PUSH' : 'SMS',
          marketingConsent: input.marketingConsent,
          marketingConsentAt: input.marketingConsent ? now : null,
          termsAcceptedAt: now,
          signupChannel: input.signupChannel,
          registeredById: input.registeredById,
          registeredAtStationId: input.registeredAtStationId,
          vehicles: input.vehicleType ? { create: { type: input.vehicleType, isDefault: true } } : undefined,
        },
        include: { vehicles: true },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppError('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit.', HttpStatus.CONFLICT);
      }
      throw e;
    }
  }

  async findByPhoneOrQr(organizationId: string, query: { phone?: string; qr?: string }): Promise<Customer> {
    const customer = query.qr
      ? await this.prisma.customer.findFirst({ where: { organizationId, qrToken: qrTokenFromPayload(query.qr) } })
      : query.phone
        ? await this.prisma.customer.findUnique({ where: { organizationId_phone: { organizationId, phone: query.phone } } })
        : null;
    if (!customer || customer.status === 'DELETED') {
      throw notFound('CUSTOMER_NOT_FOUND', 'Aucun client avec ce numéro ou ce QR code.');
    }
    return customer;
  }

  /** Ce que le pompiste a le droit de voir. */
  async summaryForStaff(customer: Customer, now = new Date()) {
    const [tier, vehicle, rewards] = await Promise.all([
      this.loyalty.tier(customer.organizationId, customer.id, now),
      this.prisma.vehicle.findFirst({ where: { customerId: customer.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }),
      this.availableRewards(customer, now),
    ]);
    return {
      id: customer.id,
      displayName: displayName(customer),
      maskedPhone: maskPhone(customer.phone),
      status: customer.status,
      tier: tier.current,
      pointsBalance: customer.pointsBalance,
      vehicleType: vehicle?.type ?? null,
      vehicleId: vehicle?.id ?? null,
      pinLocked: customer.pinLockedUntil !== null && customer.pinLockedUntil > now,
      availableRewards: rewards,
    };
  }

  async profile(customer: Customer & { vehicles: Vehicle[] }, now = new Date()) {
    const [tier, visitCount] = await Promise.all([
      this.loyalty.tier(customer.organizationId, customer.id, now),
      this.prisma.transaction.count({ where: { customerId: customer.id, status: 'VALIDATED', countsAsVisit: true } }),
    ]);
    return {
      id: customer.id,
      phone: customer.phone,
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      pointsBalance: customer.pointsBalance,
      visitCount,
      tier: tierView(tier),
      marketingConsent: customer.marketingConsent,
      qrPayload: qrPayload(customer.qrToken),
      vehicles: customer.vehicles.map((v) => ({ id: v.id, type: v.type, plate: v.plate })),
    };
  }

  async availableRewards(customer: Customer, now = new Date()) {
    const rewards = await this.prisma.reward.findMany({
      where: {
        organizationId: customer.organizationId,
        active: true,
        pointsCost: { lte: customer.pointsBalance },
        AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: now } }] }, { OR: [{ validTo: null }, { validTo: { gt: now } }] }],
      },
      orderBy: { pointsCost: 'asc' },
    });
    return rewards
      .filter((r) => r.stock === null || r.stock > 0)
      .map((r) => ({ id: r.id, name: r.name, description: r.description, imageUrl: r.imageUrl, pointsCost: r.pointsCost, available: true }));
  }
}

export function displayName(c: Pick<Customer, 'firstName' | 'lastName'>): string {
  return c.lastName ? `${c.firstName} ${c.lastName.charAt(0).toUpperCase()}.` : c.firstName;
}

export function tierView(t: TierInfo) {
  return { current: t.current, rank: t.rank, windowPoints: t.windowPoints, next: t.next, pointsToNext: t.pointsToNext };
}
