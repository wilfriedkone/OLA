import { HttpStatus, PipeTransform } from '@nestjs/common';
import { z, ZodErrorMap, ZodTypeAny } from 'zod';
import { InvalidPhoneError, normalizeCiPhone } from '../domain/phone';
import { AppError } from './errors';

/** Noms lisibles des champs, pour les messages d'erreur. */
const FIELD_LABELS: Record<string, string> = {
  phone: 'le numéro de téléphone',
  firstName: 'le prénom',
  pin: 'le code PIN',
  customerPin: 'le code PIN du client',
  staffCode: 'votre code',
  amountXof: 'la somme',
  productId: 'le produit',
  vehicleType: 'le type de véhicule',
  code: 'le code SMS',
  otpCode: 'le code SMS',
};

/** Messages zod par défaut, en français (les messages écrits dans les schémas restent prioritaires). */
const frenchErrors: ZodErrorMap = (issue, ctx) => {
  const field = FIELD_LABELS[String(issue.path[issue.path.length - 1])] ?? 'ce champ';
  if (issue.code === 'invalid_type' && issue.received === 'undefined') return { message: `Indiquez ${field}.` };
  if (issue.code === 'invalid_type') return { message: `Valeur invalide pour ${field}.` };
  if (issue.code === 'too_small') return { message: `Valeur trop petite pour ${field}.` };
  if (issue.code === 'too_big') return { message: `Valeur trop grande pour ${field}.` };
  if (issue.code === 'invalid_string' || issue.code === 'invalid_enum_value') return { message: `Valeur invalide pour ${field}.` };
  return { message: ctx.defaultError };
};
z.setErrorMap(frenchErrors);

/** Valide et transforme un corps de requête avec un schéma zod. */
export class ZodPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      throw new AppError(
        'VALIDATION_FAILED',
        [...new Set(issues.map((i) => i.message))].join(' '),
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
