import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Auth, CustomerAuth, CustomerGuard } from '../common/auth';
import { unauthorized } from '../common/errors';
import { ZodPipe } from '../common/validation';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { PrismaService } from '../prisma/prisma.service';
import { CustomersService, tierView } from './customers.service';

const page = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const LEDGER_LABELS = {
  EARN: 'Points gagnés',
  REDEEM: 'Cadeau retiré',
  REVERSAL: 'Annulation',
  ADJUST: 'Correction',
  EXPIRE: 'Points expirés',
  BONUS: 'Bonus',
} as const;

@Controller('customer/me')
@UseGuards(CustomerGuard)
export class CustomerMeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly loyalty: LoyaltyService,
  ) {}

  @Get()
  async me(@Auth() auth: CustomerAuth) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: auth.sub, organizationId: auth.org, status: 'ACTIVE' },
      include: { vehicles: true },
    });
    if (!customer) throw unauthorized();
    return this.customers.profile(customer);
  }

  @Get('transactions')
  async transactions(@Auth() auth: CustomerAuth, @Query(new ZodPipe(page)) q: z.infer<typeof page>) {
    const rows = await this.prisma.transaction.findMany({
      where: { customerId: auth.sub, organizationId: auth.org, status: 'VALIDATED' },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: { station: { select: { name: true } }, product: { select: { name: true } }, attendant: { select: { firstName: true } }, review: { select: { id: true } } },
    });
    const now = Date.now();
    const settings = await this.prisma.loyaltySettings.findUnique({ where: { organizationId: auth.org }, select: { reviewWindowHours: true } });
    const windowMs = (settings?.reviewWindowHours ?? 72) * 3_600_000;
    const items = rows.slice(0, q.limit).map((t) => ({
      id: t.id,
      occurredAt: t.occurredAt,
      stationName: t.station.name,
      productName: t.product.name,
      amountXof: t.amountXof,
      liters: t.liters === null ? null : Number(t.liters.toString()),
      pointsAwarded: t.pointsAwarded,
      attendantFirstName: t.attendant.firstName,
      canReview: !t.review && now - t.occurredAt.getTime() < windowMs,
    }));
    return { items, nextCursor: rows.length > q.limit ? items[items.length - 1].id : null };
  }

  @Get('points')
  async points(@Auth() auth: CustomerAuth, @Query(new ZodPipe(page)) q: z.infer<typeof page>) {
    const customer = await this.prisma.customer.findFirst({ where: { id: auth.sub, organizationId: auth.org }, select: { pointsBalance: true } });
    if (!customer) throw unauthorized();
    const rows = await this.prisma.pointsLedgerEntry.findMany({
      where: { customerId: auth.sub },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      include: { transaction: { select: { amountXof: true, product: { select: { name: true } } } } },
    });
    const entries = rows.slice(0, q.limit).map((e) => ({
      id: e.id,
      type: e.type,
      delta: e.delta,
      balanceAfter: e.balanceAfter,
      label: e.transaction ? `${e.transaction.product.name} ${e.transaction.amountXof.toLocaleString('fr-FR')} F` : (e.reason ?? LEDGER_LABELS[e.type]),
      createdAt: e.createdAt,
    }));
    return {
      balance: customer.pointsBalance,
      tier: tierView(await this.loyalty.tier(auth.org, auth.sub)),
      entries,
      nextCursor: rows.length > q.limit ? entries[entries.length - 1].id : null,
    };
  }
}
