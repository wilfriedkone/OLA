import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { z } from 'zod';
import { AdminAuth, AdminGuard, Auth } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { hashPin } from '../common/secrets';
import { ciPhone, pin, uuid, ZodPipe } from '../common/validation';
import { formatPhone } from '../domain/phone';
import { pinProblem } from '../domain/pin';
import { PrismaService } from '../prisma/prisma.service';
import { audit, period, periodQuery, requireRole, stationScope, targetStation, toCsv } from './admin-common';

const staffBody = z.object({
  stationId: uuid.optional(),
  firstName: z.string().trim().min(1, 'Indiquez le prénom.').max(50),
  lastName: z.string().trim().min(1, 'Indiquez le nom.').max(50),
  phone: ciPhone,
  role: z.enum(['ATTENDANT', 'CASHIER', 'MANAGER']).default('ATTENDANT'),
  staffCode: z.string().trim().regex(/^\d{2,6}$/, 'Le code personnel contient 2 à 6 chiffres.'),
  pin,
  password: z.string().min(10, 'Le mot de passe du back-office doit faire au moins 10 caractères.').optional(),
});
const staffPatch = z.object({
  firstName: z.string().trim().min(1).max(50).optional(),
  lastName: z.string().trim().min(1).max(50).optional(),
  active: z.boolean().optional(),
  pin: pin.optional(),
  blockedPhones: z.array(ciPhone).max(20).optional(),
});
const deviceBody = z.object({ stationId: uuid.optional(), name: z.string().trim().min(2, 'Donnez un nom au téléphone.').max(60) });
const exportQuery = z.object({ ...periodQuery, stationId: uuid.optional() });

const fullName = (p: { firstName: string; lastName: string | null }) => [p.firstName, p.lastName].filter(Boolean).join(' ');

@Controller('admin')
@UseGuards(AdminGuard)
export class TeamController {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------- Personnel

  @Get('staff')
  async staff(@Auth() auth: AdminAuth, @Query(new ZodPipe(z.object({ stationId: uuid.optional() }))) q: { stationId?: string }) {
    const stationId = stationScope(auth, q.stationId);
    const rows = await this.prisma.staffUser.findMany({
      where: { organizationId: auth.org, role: { not: 'SUPER_ADMIN' }, ...(stationId ? { stationId } : {}) },
      orderBy: [{ active: 'desc' }, { role: 'asc' }, { firstName: 'asc' }],
      include: { blockedPhones: true, station: { select: { name: true } } },
    });
    return rows.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      phone: formatPhone(s.phone),
      role: s.role,
      staffCode: s.staffCode,
      active: s.active,
      station: s.station?.name ?? null,
      hasBackOfficeAccess: s.passwordHash !== null,
      blockedPhones: s.blockedPhones.filter((b) => b.phone !== s.phone).map((b) => formatPhone(b.phone)),
      createdAt: s.createdAt,
    }));
  }

  @Post('staff')
  async createStaff(@Auth() auth: AdminAuth, @Body(new ZodPipe(staffBody)) body: z.infer<typeof staffBody>) {
    if (body.role === 'MANAGER') requireRole(auth, 'ORG_ADMIN');
    const stationId = targetStation(auth, body.stationId);
    const problem = pinProblem(body.pin, body.phone);
    if (problem) throw new AppError('PIN_TOO_WEAK', 'Code PIN trop simple : évitez 0000, 1234 ou la fin du numéro.');
    try {
      const s = await this.prisma.staffUser.create({
        data: {
          organizationId: auth.org,
          stationId,
          role: body.role,
          firstName: body.firstName,
          lastName: body.lastName,
          phone: body.phone,
          staffCode: body.staffCode,
          pinHash: await hashPin(body.pin),
          passwordHash: body.password ? await hashPin(body.password) : null,
        },
      });
      await audit(this.prisma, auth, 'staff.create', 'StaffUser', s.id, null, { name: fullName(s), role: s.role, staffCode: s.staffCode });
      return { id: s.id, firstName: s.firstName, lastName: s.lastName, role: s.role, staffCode: s.staffCode };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppError('CONFLICT', `Le code personnel ${body.staffCode} est déjà utilisé.`, HttpStatus.CONFLICT);
      }
      throw e;
    }
  }

  /** Modifier, désactiver, réinitialiser le PIN ou déclarer les numéros qu'un employé n'a pas le droit de créditer. */
  @Patch('staff/:id')
  async updateStaff(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(staffPatch)) body: z.infer<typeof staffPatch>) {
    const s = await this.prisma.staffUser.findFirst({ where: { id, organizationId: auth.org } });
    if (!s) throw notFound('NOT_FOUND', 'Employé introuvable.');
    stationScope(auth, s.stationId ?? undefined);
    if (s.role === 'ORG_ADMIN' || (s.role === 'MANAGER' && auth.role !== 'ORG_ADMIN' && s.id !== auth.sub)) requireRole(auth, 'ORG_ADMIN');
    if (body.active === false && s.id === auth.sub) throw new AppError('VALIDATION_FAILED', 'Vous ne pouvez pas désactiver votre propre compte.');
    if (body.pin && pinProblem(body.pin, s.phone)) throw new AppError('PIN_TOO_WEAK', 'Code PIN trop simple : évitez 0000, 1234 ou la fin du numéro.');

    await this.prisma.$transaction(async (db) => {
      await db.staffUser.update({
        where: { id },
        data: {
          ...(body.firstName ? { firstName: body.firstName } : {}),
          ...(body.lastName ? { lastName: body.lastName } : {}),
          ...(body.active !== undefined ? { active: body.active } : {}),
          ...(body.pin ? { pinHash: await hashPin(body.pin) } : {}),
        },
      });
      if (body.blockedPhones) {
        await db.staffBlockedPhone.deleteMany({ where: { staffId: id } });
        const phones = [...new Set(body.blockedPhones.filter((p) => p !== s.phone))];
        if (phones.length) await db.staffBlockedPhone.createMany({ data: phones.map((phone) => ({ staffId: id, phone, reason: 'Proche déclaré' })) });
      }
      await audit(db, auth, 'staff.update', 'StaffUser', id, { active: s.active }, { ...body, pin: body.pin ? '••••' : undefined });
    });
    return { id, updated: true };
  }

  // ---------------------------------------------------------------- Téléphones de la station

  @Get('devices')
  async devices(@Auth() auth: AdminAuth, @Query(new ZodPipe(z.object({ stationId: uuid.optional() }))) q: { stationId?: string }) {
    const stationId = stationScope(auth, q.stationId);
    return this.prisma.device.findMany({
      where: { station: { organizationId: auth.org }, ...(stationId ? { stationId } : {}) },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
      include: { station: { select: { name: true } } },
    });
  }

  /** Enrôler un téléphone : l'identifiant renvoyé est saisi une fois dans l'app pompiste. */
  @Post('devices')
  async createDevice(@Auth() auth: AdminAuth, @Body(new ZodPipe(deviceBody)) body: z.infer<typeof deviceBody>) {
    const stationId = targetStation(auth, body.stationId);
    const d = await this.prisma.device.create({ data: { stationId, name: body.name } });
    await audit(this.prisma, auth, 'device.create', 'Device', d.id, null, { name: d.name });
    return d;
  }

  /** Désactiver un téléphone perdu ou volé : plus aucun pompiste ne peut s'y connecter. */
  @Patch('devices/:id')
  async updateDevice(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.object({ active: z.boolean() }))) body: { active: boolean }) {
    const d = await this.prisma.device.findFirst({ where: { id, station: { organizationId: auth.org } } });
    if (!d) throw notFound('NOT_FOUND', 'Téléphone introuvable.');
    stationScope(auth, d.stationId);
    await this.prisma.device.update({ where: { id }, data: { active: body.active } });
    await audit(this.prisma, auth, body.active ? 'device.enable' : 'device.disable', 'Device', id, { active: d.active }, body);
    return { id, active: body.active };
  }

  // ---------------------------------------------------------------- Exports

  /** Export CSV (ouvrable dans Excel) : passages, clients, avis, mouvements de points. */
  @Get('exports/:dataset')
  async export(
    @Auth() auth: AdminAuth,
    @Param('dataset', new ZodPipe(z.enum(['transactions', 'customers', 'reviews', 'ledger']))) dataset: 'transactions' | 'customers' | 'reviews' | 'ledger',
    @Query(new ZodPipe(exportQuery)) q: z.infer<typeof exportQuery>,
    @Res() res: Response,
  ) {
    const stationId = stationScope(auth, q.stationId);
    const { from, to } = period(q);
    let csv: string;

    if (dataset === 'transactions') {
      const rows = await this.prisma.transaction.findMany({
        where: { organizationId: auth.org, occurredAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
        orderBy: { occurredAt: 'asc' },
        include: { customer: true, attendant: true, product: true, station: true },
      });
      csv = toCsv(
        ['Date', 'Station', 'Client', 'Téléphone', 'Produit', 'Somme (F)', 'Litres', 'Prix/L', 'Points', 'Visite', 'Paiement', 'Pompiste', 'Statut', 'Motif'],
        rows.map((t) => [
          t.occurredAt, t.station.name, fullName(t.customer), formatPhone(t.customer.phone), t.product.name, t.amountXof,
          t.liters?.toString().replace('.', ',') ?? '', t.unitPriceXof ?? '', t.pointsAwarded, t.countsAsVisit ? 'oui' : 'non',
          t.paymentMethod, fullName(t.attendant), t.status, t.rejectionCode ?? t.cancelReason ?? '',
        ]),
      );
    } else if (dataset === 'customers') {
      const rows = await this.prisma.customer.findMany({ where: { organizationId: auth.org, status: { not: 'DELETED' } }, orderBy: { createdAt: 'asc' } });
      csv = toCsv(
        ['Inscrit le', 'Prénom', 'Nom', 'Téléphone', 'Points', 'Statut', 'Inscription', 'Smartphone', 'Accepte les offres'],
        rows.map((c) => [c.createdAt, c.firstName, c.lastName ?? '', formatPhone(c.phone), c.pointsBalance, c.status, c.signupChannel, c.hasSmartphone ? 'oui' : 'non', c.marketingConsent ? 'oui' : 'non']),
      );
    } else if (dataset === 'reviews') {
      const rows = await this.prisma.review.findMany({
        where: { organizationId: auth.org, createdAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
        orderBy: { createdAt: 'asc' },
        include: { customer: true, attendant: true },
      });
      csv = toCsv(
        ['Date', 'Note', 'Étiquettes', 'Commentaire', 'Pompiste', 'Client', 'Statut', 'Note interne'],
        rows.map((r) => [r.createdAt, r.rating, r.tags.join(', '), r.comment ?? '', r.attendant ? fullName(r.attendant) : '', fullName(r.customer), r.status, r.internalNote ?? '']),
      );
    } else {
      const rows = await this.prisma.pointsLedgerEntry.findMany({
        where: { organizationId: auth.org, createdAt: { gte: from, lt: to }, ...(stationId ? { stationId } : {}) },
        orderBy: { createdAt: 'asc' },
        include: { customer: true },
      });
      csv = toCsv(
        ['Date', 'Client', 'Téléphone', 'Mouvement', 'Points', 'Solde après', 'Motif'],
        rows.map((e) => [e.createdAt, fullName(e.customer), formatPhone(e.customer.phone), e.type, e.delta, e.balanceAfter, e.reason ?? '']),
      );
    }

    await audit(this.prisma, auth, 'export', dataset, null, null, { from, to, stationId });
    const name = `ola-${dataset}-${from.toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(csv);
  }
}
