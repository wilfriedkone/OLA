import { Customer, Prisma } from '@prisma/client';
import { StaffAuth } from '../common/auth';
import { verifyPin } from '../common/secrets';
import { isPinLocked, nextPinState } from '../domain/pin';

export type PinCheck =
  | { ok: true }
  | { ok: false; code: 'PIN_INVALID' | 'PIN_LOCKED'; details: { attemptsLeft?: number; lockedUntil: Date | null } };

/**
 * Vérifie le PIN tapé par le client sur l'appareil du pompiste (passage, retrait de cadeau).
 * Met à jour le compteur d'erreurs, bloque le compte après N erreurs et alerte le gérant.
 * À appeler dans une transaction SQL qui a verrouillé la ligne du client.
 */
export async function checkCustomerPin(
  db: Prisma.TransactionClient,
  staff: StaffAuth,
  customer: Customer,
  pin: string,
  settings: { pinMaxAttempts: number; pinLockMinutes: number },
  now: Date,
): Promise<PinCheck> {
  const lock = { failedCount: customer.pinFailedCount, lockedUntil: customer.pinLockedUntil };
  if (isPinLocked(lock, now)) return { ok: false, code: 'PIN_LOCKED', details: { lockedUntil: lock.lockedUntil } };

  const pinOk = await verifyPin(customer.pinHash, pin);
  const next = nextPinState(lock, pinOk, now, settings);
  if (next.failedCount !== lock.failedCount || next.lockedUntil?.getTime() !== lock.lockedUntil?.getTime()) {
    await db.customer.update({
      where: { id: customer.id },
      data: { pinFailedCount: next.failedCount, pinLockedUntil: next.lockedUntil },
    });
  }
  if (pinOk) return { ok: true };

  if (next.justLocked) {
    await db.fraudAlert.create({
      data: {
        organizationId: staff.org,
        stationId: staff.station,
        type: 'PIN_FAILED_REPEATED',
        severity: 'WARNING',
        staffId: staff.sub,
        customerId: customer.id,
        details: { lockedUntil: next.lockedUntil } as Prisma.InputJsonValue,
      },
    });
  }
  const attemptsLeft = next.justLocked ? 0 : settings.pinMaxAttempts - next.failedCount;
  return { ok: false, code: next.justLocked ? 'PIN_LOCKED' : 'PIN_INVALID', details: { attemptsLeft, lockedUntil: next.lockedUntil } };
}
