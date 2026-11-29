import { Injectable, Logger } from '@nestjs/common';

/**
 * Envoi de SMS. Le fournisseur réel (agrégateur ivoirien, Orange, MTN…) sera branché
 * ici quand le client l'aura choisi. En attendant, les SMS sont écrits dans les journaux.
 */
export abstract class SmsService {
  abstract send(phoneE164: string, text: string): Promise<{ costXof?: number }>;
}

@Injectable()
export class ConsoleSmsService extends SmsService {
  private readonly logger = new Logger('SMS');

  async send(phoneE164: string, text: string): Promise<{ costXof?: number }> {
    this.logger.log(`→ ${phoneE164} : ${text}`);
    return {};
  }
}
