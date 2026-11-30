import { hash, verify } from '@node-rs/argon2';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from './config';

/** Hache un PIN (client ou personnel) avec argon2id. Le PIN n'est jamais stocké en clair. */
export function hashPin(pin: string): Promise<string> {
  return hash(pin, { memoryCost: 19_456, timeCost: 2, parallelism: 1 });
}

export async function verifyPin(pinHash: string, pin: string): Promise<boolean> {
  try {
    return await verify(pinHash, pin);
  } catch {
    return false;
  }
}

/** Code SMS à 6 chiffres. */
export function generateOtpCode(): string {
  return String(randomInt(0, 10 ** config.otp.length)).padStart(config.otp.length, '0');
}

/** Empreinte d'un code SMS : valable quelques minutes, un HMAC avec secret suffit. */
export function otpDigest(phone: string, code: string): string {
  return createHmac('sha256', config.otpPepper).update(`${phone}:${code}`).digest('hex');
}

export function sameDigest(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Jeton du QR code client : aléatoire, sans rapport avec le numéro. */
export function generateQrToken(): string {
  return randomBytes(12).toString('hex');
}

export const QR_PREFIX = 'OLA1:';
export const qrPayload = (token: string) => `${QR_PREFIX}${token}`;
export const qrTokenFromPayload = (payload: string) =>
  payload.startsWith(QR_PREFIX) ? payload.slice(QR_PREFIX.length) : payload;
