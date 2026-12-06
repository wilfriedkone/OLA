/**
 * Configuration lue dans les variables d'environnement.
 * En production, les secrets sont obligatoires : le serveur refuse de démarrer sans eux.
 */
const isProduction = process.env.NODE_ENV === 'production';

function secret(name: string, devDefault: string): string {
  const value = process.env[name];
  if (value && value.length >= 32) return value;
  if (isProduction) {
    throw new Error(`Variable ${name} manquante ou trop courte (32 caractères minimum).`);
  }
  return devDefault;
}

export const config = {
  isProduction,
  jwtSecret: secret('JWT_SECRET', 'dev-only-jwt-secret-change-me-0123456789'),
  otpPepper: secret('OTP_PEPPER', 'dev-only-otp-pepper-change-me-0123456789'),
  customerAccessTtl: '1h',
  customerRefreshTtl: '60d',
  registrationTtl: '15m',
  staffAccessTtl: '12h',
  adminAccessTtl: '8h',
  otp: {
    length: 6,
    ttlMinutes: 5,
    maxAttempts: 5,
    resendSeconds: 60,
    maxPerHour: 5,
  },
  /** Un passage ne peut pas être daté de plus de N minutes dans le futur (horloge du téléphone). */
  maxClockSkewMinutes: 5,
  /** Un passage hors ligne plus vieux que N jours est refusé. */
  maxOfflineAgeDays: 7,
};
