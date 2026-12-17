import { Injectable, Logger } from '@nestjs/common';
import { appendFileSync } from 'node:fs';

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
    const line = `→ ${phoneE164} : ${text}`;
    this.logger.log(line);
    // Démonstration uniquement : la page « Codes SMS » lit ce fichier (jamais en production avec de vrais clients).
    if (process.env.SMS_LOG_FILE) {
      try {
        appendFileSync(process.env.SMS_LOG_FILE, `${new Date().toISOString()} [SMS] ${line}\n`);
      } catch {
        /* le fichier est facultatif */
      }
    }
    return {};
  }
}
