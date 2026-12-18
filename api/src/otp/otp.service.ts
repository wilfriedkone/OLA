import { HttpStatus, Injectable } from '@nestjs/common';
import { OtpPurpose } from '@prisma/client';
import { config } from '../common/config';
import { AppError } from '../common/errors';
import { generateOtpCode, otpDigest, sameDigest } from '../common/secrets';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
  ) {}

  /** Envoie un code SMS. Limite : 1 envoi par minute et 5 par heure pour un même numéro. */
  async request(phone: string, purpose: OtpPurpose, now = new Date()): Promise<{ expiresAt: Date; retryAfterSeconds: number }> {
    const hourAgo = new Date(now.getTime() - 3_600_000);
    const recent = await this.prisma.otpChallenge.findMany({
      where: { phone, createdAt: { gt: hourAgo } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    const last = recent[0];
    if (last) {
      const elapsed = (now.getTime() - last.createdAt.getTime()) / 1000;
      if (elapsed < config.otp.resendSeconds) {
        const wait = Math.ceil(config.otp.resendSeconds - elapsed);
        throw new AppError('TOO_MANY_REQUESTS', `Patientez ${wait} s avant de redemander un code.`, HttpStatus.TOO_MANY_REQUESTS, {
          retryAfterSeconds: wait,
        });
      }
    }
    if (recent.length >= config.otp.maxPerHour) {
      throw new AppError('TOO_MANY_REQUESTS', 'Trop de codes demandés pour ce numéro. Réessayez dans une heure.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = generateOtpCode();
    const expiresAt = new Date(now.getTime() + config.otp.ttlMinutes * 60_000);
    await this.prisma.otpChallenge.create({
      data: { phone, purpose, codeHash: otpDigest(phone, code), expiresAt },
    });
    await this.sms.send(phone, `OLA CLUB : votre code est ${code}. Valable ${config.otp.ttlMinutes} minutes. Ne le partagez avec personne.`);
    return { expiresAt, retryAfterSeconds: config.otp.resendSeconds };
  }

  /** Vérifie un code. Le code est consommé en cas de succès. 5 essais maximum. */
  async verify(phone: string, purposes: OtpPurpose[], code: string, now = new Date()): Promise<void> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, purpose: { in: purposes }, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt <= now || challenge.attempts >= config.otp.maxAttempts) {
      throw new AppError('OTP_EXPIRED', 'Ce code a expiré. Demandez un nouveau code.');
    }
    const ok = sameDigest(challenge.codeHash, otpDigest(phone, code));
    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: ok ? { consumedAt: now, attempts: { increment: 1 } } : { attempts: { increment: 1 } },
    });
    if (!ok) {
      const left = config.otp.maxAttempts - challenge.attempts - 1;
      throw new AppError('OTP_INVALID', left > 0 ? `Code incorrect. Il reste ${left} essai(s).` : 'Code incorrect. Demandez un nouveau code.', undefined, {
        attemptsLeft: Math.max(left, 0),
      });
    }
  }
}
