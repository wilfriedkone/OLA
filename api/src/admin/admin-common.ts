import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AdminAuth } from '../common/auth';
import { AppError, forbidden } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Périmètre des données visibles :
 * - un gérant (MANAGER) ne voit que SA station ;
 * - un administrateur d'enseigne (ORG_ADMIN) voit toutes les stations de son enseigne,
 *   ou une seule s'il la choisit dans les filtres.
 */
export function stationScope(auth: AdminAuth, requested?: string): string | undefined {
  if (auth.role === 'MANAGER') {
    if (requested && requested !== auth.station) throw forbidden("Vous n'avez pas accès à cette station.");
    return auth.station ?? undefined;
  }
  return requested;
}

/** Station sur laquelle on écrit (prix, appareils, personnel). Obligatoire pour un administrateur d'enseigne. */
export function targetStation(auth: AdminAuth, requested?: string): string {
  const s = stationScope(auth, requested);
  if (!s) throw new AppError('VALIDATION_FAILED', 'Choisissez la station concernée.');
  return s;
}

export function requireRole(auth: AdminAuth, ...roles: AdminAuth['role'][]): void {
  if (!roles.includes(auth.role)) throw forbidden("Cette action est réservée à l'administrateur de l'enseigne.");
}

/** Période en jours entiers (Abidjan = UTC) : du début de `from` à la fin de `to`. Par défaut : les 7 derniers jours. */
export const periodQuery = {
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format AAAA-MM-JJ').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date au format AAAA-MM-JJ').optional(),
};

export function period(q: { from?: string; to?: string }, now = new Date()): { from: Date; to: Date } {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const to = q.to ? new Date(`${q.to}T00:00:00Z`) : today;
  const from = q.from ? new Date(`${q.from}T00:00:00Z`) : new Date(to.getTime() - 6 * 86_400_000);
  if (from > to) throw new AppError('VALIDATION_FAILED', 'La date de début doit précéder la date de fin.');
  return { from, to: new Date(to.getTime() + 86_400_000) }; // `to` exclu
}

export const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

export function paged<T>(items: T[], total: number, page: number, limit: number) {
  return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** Journal d'audit des opérations sensibles faites depuis le back-office. */
export async function audit(
  db: PrismaService | Prisma.TransactionClient,
  auth: AdminAuth,
  action: string,
  entityType: string,
  entityId: string | null,
  before: unknown,
  after: unknown,
): Promise<void> {
  await db.auditLog.create({
    data: {
      organizationId: auth.org,
      actorType: 'STAFF',
      actorId: auth.sub,
      action,
      entityType,
      entityId,
      before: (before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (after ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}

/** CSV lisible par Excel en français : séparateur « ; », encodage UTF-8 avec BOM. */
export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined | Date)[][]): string {
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = v instanceof Date ? v.toISOString().replace('T', ' ').slice(0, 19) : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [headers, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
