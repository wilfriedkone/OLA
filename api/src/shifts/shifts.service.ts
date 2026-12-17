import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StaffAuth } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { centilitersToDecimalString, decimalToCentiliters } from '../domain/money';
import { reconcile } from '../domain/reconciliation';
import { PrismaService } from '../prisma/prisma.service';

export interface ReadingInput {
  nozzleId: string;
  /** Index du totalisateur, en litres (2 décimales). */
  valueLiters: number;
  photoUrl?: string;
}

const RECONCILIATION_TOLERANCE_PCT_DEFAULT = 0.5;

const shiftInclude = {
  attendant: { select: { firstName: true, lastName: true } },
  readings: { include: { nozzle: { include: { pump: true, product: { select: { id: true, name: true } } } } } },
  reconciliation: true,
  _count: { select: { transactions: { where: { status: 'VALIDATED' as const } } } },
} satisfies Prisma.ShiftInclude;

type ShiftWithAll = Prisma.ShiftGetPayload<{ include: typeof shiftInclude }>;

/**
 * Services des pompistes (docs/01-regles-metier.md, section 9) :
 * index de début, passages rattachés, index de fin, rapprochement litres pompés / litres fidélité.
 */
@Injectable()
export class ShiftsService {
  constructor(private readonly prisma: PrismaService) {}

  async current(staff: StaffAuth) {
    const shift = await this.prisma.shift.findFirst({
      where: { attendantId: staff.sub, stationId: staff.station, status: 'OPEN' },
      include: shiftInclude,
    });
    return shift ? this.view(shift) : null;
  }

  /** Ouvrir son service : un index de début par pistolet utilisé. */
  async open(staff: StaffAuth, readings: ReadingInput[]) {
    return this.prisma.$transaction(async (db) => {
      const existing = await db.shift.findFirst({ where: { attendantId: staff.sub, status: 'OPEN' }, select: { id: true } });
      if (existing) throw new AppError('CONFLICT', 'Vous avez déjà un service ouvert. Fermez-le avant d’en ouvrir un autre.', HttpStatus.CONFLICT);

      const nozzles = await this.nozzles(db, staff, readings);
      // Un pistolet ne peut être suivi que par un seul service ouvert à la fois.
      const busy = await db.meterReading.findFirst({
        where: { nozzleId: { in: nozzles.map((n) => n.id) }, kind: 'START', shift: { status: 'OPEN' } },
        include: { nozzle: true, shift: { include: { attendant: { select: { firstName: true } } } } },
      });
      if (busy) {
        throw new AppError('CONFLICT', `Le pistolet ${busy.nozzle.label} est déjà suivi par le service de ${busy.shift.attendant.firstName}.`, HttpStatus.CONFLICT);
      }

      // L'index ne recule jamais : il doit être au moins égal au dernier index de fin relevé.
      for (const r of readings) {
        const last = await db.meterReading.findFirst({ where: { nozzleId: r.nozzleId, kind: 'END' }, orderBy: { recordedAt: 'desc' } });
        if (last && decimalToCentiliters(last.valueLiters.toString()) > Math.round(r.valueLiters * 100)) {
          const label = nozzles.find((n) => n.id === r.nozzleId)?.label ?? 'ce pistolet';
          throw new AppError(
            'READING_LOWER_THAN_START',
            `Index de ${label} inférieur au dernier relevé (${last.valueLiters.toString().replace('.', ',')} L). Vérifiez le compteur.`,
            undefined,
            { nozzleId: r.nozzleId, lastEnd: Number(last.valueLiters) },
          );
        }
      }

      const shift = await db.shift.create({ data: { stationId: staff.station, attendantId: staff.sub } });
      await db.meterReading.createMany({
        data: readings.map((r) => ({
          shiftId: shift.id,
          nozzleId: r.nozzleId,
          kind: 'START' as const,
          valueLiters: centilitersToDecimalString(Math.round(r.valueLiters * 100)),
          photoUrl: r.photoUrl,
          recordedById: staff.sub,
        })),
      });
      return this.view(await db.shift.findUniqueOrThrow({ where: { id: shift.id }, include: shiftInclude }));
    });
  }

  /** Fermer son service : index de fin des mêmes pistolets, puis rapprochement et alerte en cas d'écart. */
  async close(staff: StaffAuth, shiftId: string, readings: ReadingInput[], now = new Date()) {
    return this.prisma.$transaction(async (db) => {
      const shift = await db.shift.findFirst({
        where: { id: shiftId, attendantId: staff.sub, stationId: staff.station },
        include: { readings: { where: { kind: 'START' }, include: { nozzle: true } } },
      });
      if (!shift) throw notFound('NOT_FOUND', 'Service introuvable.');
      if (shift.status !== 'OPEN') throw new AppError('CONFLICT', 'Ce service est déjà fermé.', HttpStatus.CONFLICT);

      const expected = new Set(shift.readings.map((r) => r.nozzleId));
      const given = new Set(readings.map((r) => r.nozzleId));
      const missing = shift.readings.filter((r) => !given.has(r.nozzleId)).map((r) => r.nozzle.label);
      if (missing.length || readings.some((r) => !expected.has(r.nozzleId))) {
        throw new AppError('READINGS_INCOMPLETE', `Relevez l'index de fin de chaque pistolet du service${missing.length ? ` (manque : ${missing.join(', ')})` : ''}.`);
      }

      const pairs = shift.readings.map((start) => {
        const end = readings.find((r) => r.nozzleId === start.nozzleId)!;
        return {
          nozzleId: start.nozzleId,
          productId: start.nozzle.productId,
          label: start.nozzle.label,
          startCl: decimalToCentiliters(start.valueLiters.toString()),
          endCl: Math.round(end.valueLiters * 100),
        };
      });
      const lower = pairs.find((p) => p.endCl < p.startCl);
      if (lower) {
        throw new AppError('READING_LOWER_THAN_START', `L'index de fin de ${lower.label} est inférieur à l'index de début. Vérifiez le compteur.`, undefined, { nozzleId: lower.nozzleId });
      }

      // Litres fidélité du service, par produit (passages validés rattachés à ce service).
      const loyalty = await db.transaction.groupBy({ by: ['productId'], where: { shiftId: shift.id, status: 'VALIDATED' }, _sum: { liters: true } });
      const loyaltyCl = Object.fromEntries(
        loyalty.filter((l) => l._sum.liters !== null).map((l) => [l.productId, decimalToCentiliters(l._sum.liters!.toString())]),
      );
      const settings = await db.loyaltySettings.findFirst({ where: { organization: { stations: { some: { id: staff.station } } } } });
      const tolerance = settings ? Number(settings.reconciliationTolerancePct) : RECONCILIATION_TOLERANCE_PCT_DEFAULT;
      const lines = reconcile(pairs, loyaltyCl, tolerance);

      await db.meterReading.createMany({
        data: readings.map((r) => ({
          shiftId: shift.id,
          nozzleId: r.nozzleId,
          kind: 'END' as const,
          valueLiters: centilitersToDecimalString(Math.round(r.valueLiters * 100)),
          photoUrl: r.photoUrl,
          recordedById: staff.sub,
        })),
      });
      await db.reconciliationLine.createMany({
        data: lines.map((l) => ({
          shiftId: shift.id,
          productId: l.productId,
          pumpedLiters: centilitersToDecimalString(l.pumpedCl),
          loyaltyLiters: centilitersToDecimalString(l.loyaltyCl),
          captureRate: Math.min(l.captureRate, 9.9999).toFixed(4),
          overCaptured: l.overCaptured,
        })),
      });
      await db.shift.update({ where: { id: shift.id }, data: { status: 'CLOSED', endedAt: now } });

      const over = lines.filter((l) => l.overCaptured);
      if (over.length) {
        await db.fraudAlert.create({
          data: {
            organizationId: staff.org,
            stationId: staff.station,
            type: 'RECONCILIATION_GAP',
            severity: 'CRITICAL',
            staffId: staff.sub,
            shiftId: shift.id,
            details: { lines: over.map((l) => ({ productId: l.productId, pumpedLiters: l.pumpedCl / 100, loyaltyLiters: l.loyaltyCl / 100 })) } as Prisma.InputJsonValue,
          },
        });
      }
      return this.view(await db.shift.findUniqueOrThrow({ where: { id: shift.id }, include: shiftInclude }));
    });
  }

  private async nozzles(db: Prisma.TransactionClient, staff: StaffAuth, readings: ReadingInput[]) {
    if (!readings.length) throw new AppError('READINGS_INCOMPLETE', 'Choisissez au moins une pompe et relevez ses index.');
    const ids = readings.map((r) => r.nozzleId);
    if (new Set(ids).size !== ids.length) throw new AppError('VALIDATION_FAILED', 'Un pistolet apparaît deux fois.');
    const nozzles = await db.nozzle.findMany({ where: { id: { in: ids }, active: true, pump: { stationId: staff.station } } });
    if (nozzles.length !== ids.length) throw new AppError('VALIDATION_FAILED', "Pistolet inconnu dans cette station.");
    return nozzles;
  }

  /** Vue d'un service : pistolets avec index de début et de fin, rapprochement par produit. */
  view(s: ShiftWithAll) {
    const byNozzle = new Map<string, { nozzleId: string; label: string; pumpNumber: number; product: string; productId: string; start: number | null; end: number | null; startPhoto: string | null; endPhoto: string | null }>();
    for (const r of s.readings) {
      const row = byNozzle.get(r.nozzleId) ?? {
        nozzleId: r.nozzleId,
        label: r.nozzle.label,
        pumpNumber: r.nozzle.pump.number,
        product: r.nozzle.product.name,
        productId: r.nozzle.product.id,
        start: null,
        end: null,
        startPhoto: null,
        endPhoto: null,
      };
      if (r.kind === 'START') {
        row.start = Number(r.valueLiters);
        row.startPhoto = r.photoUrl;
      } else {
        row.end = Number(r.valueLiters);
        row.endPhoto = r.photoUrl;
      }
      byNozzle.set(r.nozzleId, row);
    }
    const nozzles = [...byNozzle.values()].sort((a, b) => a.pumpNumber - b.pumpNumber || a.label.localeCompare(b.label));
    const productName = (id: string) => nozzles.find((n) => n.productId === id)?.product ?? '?';
    return {
      id: s.id,
      status: s.status,
      attendant: `${s.attendant.firstName} ${s.attendant.lastName}`.trim(),
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      managerNote: s.managerNote,
      transactionCount: s._count.transactions,
      nozzles,
      reconciliation: s.reconciliation.map((l) => ({
        productId: l.productId,
        productName: productName(l.productId),
        pumpedLiters: Number(l.pumpedLiters),
        loyaltyLiters: Number(l.loyaltyLiters),
        captureRate: Number(l.captureRate),
        overCaptured: l.overCaptured,
      })),
    };
  }
}

export const SHIFT_INCLUDE = shiftInclude;
