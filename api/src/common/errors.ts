import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** Codes d'erreur stables, traduits par les apps (voir docs/api/openapi.yaml, schéma Error). */
export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'TOO_MANY_REQUESTS'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'PIN_TOO_WEAK'
  | 'PIN_INVALID'
  | 'PIN_LOCKED'
  | 'CUSTOMER_INACTIVE'
  | 'CUSTOMER_NOT_FOUND'
  | 'PHONE_ALREADY_REGISTERED'
  | 'SELF_CREDIT_FORBIDDEN'
  | 'VEHICLE_CAP_EXCEEDED'
  | 'DAILY_CAP_EXCEEDED'
  | 'PRICE_MISSING'
  | 'PRODUCT_NOT_FOUND'
  | 'OCCURRED_AT_INVALID'
  | 'TRANSACTION_ID_CONFLICT'
  | 'INSUFFICIENT_POINTS'
  | 'REWARD_UNAVAILABLE'
  | 'REVIEW_NOT_ALLOWED'
  | 'READINGS_INCOMPLETE'
  | 'READING_LOWER_THAN_START';

export class AppError extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    status: number = HttpStatus.UNPROCESSABLE_ENTITY,
    public readonly details?: Record<string, unknown>,
  ) {
    super({ code, message, details }, status);
  }
}

export const unauthorized = (message = 'Session absente ou expirée. Reconnectez-vous.') =>
  new AppError('UNAUTHORIZED', message, HttpStatus.UNAUTHORIZED);
export const forbidden = (message = "Vous n'avez pas accès à cette action.") =>
  new AppError('FORBIDDEN', message, HttpStatus.FORBIDDEN);
export const notFound = (code: ErrorCode, message: string) => new AppError(code, message, HttpStatus.NOT_FOUND);

/** Toutes les erreurs sortent au même format : { code, message, details? }. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Erreurs');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppError) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code: ErrorCode =
        status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : 'VALIDATION_FAILED';
      res.status(status).json({ code, message: exception.message });
      return;
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Erreur inattendue du serveur. Réessayez.' });
  }
}
