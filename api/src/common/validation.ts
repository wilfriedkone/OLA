import { HttpStatus, PipeTransform } from '@nestjs/common';
import { z, ZodTypeAny } from 'zod';
import { InvalidPhoneError, normalizeCiPhone } from '../domain/phone';
import { AppError } from './errors';

/** Valide et transforme un corps de requête avec un schéma zod. */
export class ZodPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      throw new AppError(
        'VALIDATION_FAILED',
        issues.map((i) => (i.field ? `${i.field} : ${i.message}` : i.message)).join(' ; '),
        HttpStatus.UNPROCESSABLE_ENTITY,
        { issues },
      );
    }
    return result.data;
  }
}

/** Numéro ivoirien, accepté dans tous les formats courants, rendu en E.164. */
export const ciPhone = z.string().transform((raw, ctx) => {
  try {
    return normalizeCiPhone(raw);
  } catch (e) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: e instanceof InvalidPhoneError ? e.message : 'Numéro invalide' });
    return z.NEVER;
  }
});

export const pin = z.string().regex(/^\d{4}$/, 'Le code PIN doit contenir 4 chiffres');
export const uuid = z.string().uuid('Identifiant invalide');
export const vehicleType = z.enum(['MOTO', 'CAR', 'TAXI', 'MINIBUS', 'TRUCK', 'OTHER']);
export const paymentMethod = z.enum(['CASH', 'MOBILE_MONEY', 'CARD', 'OTHER', 'UNKNOWN']);
