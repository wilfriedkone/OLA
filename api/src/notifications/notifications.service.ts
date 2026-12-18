import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatXof } from '../domain/money';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';

const REASONS: Record<string, string> = {
  PIN_INVALID: 'code secret incorrect',
  PIN_LOCKED: 'trop de codes secrets incorrects',
  VEHICLE_CAP_EXCEEDED: 'quantité trop élevée pour le véhicule',
  DAILY_CAP_EXCEEDED: 'plafond journalier atteint',
  SELF_CREDIT_FORBIDDEN: 'passage non autorisé',
  CUSTOMER_INACTIVE: 'compte bloqué',
  PRICE_MISSING: 'prix du produit non configuré',
};

/** Messages envoyés aux clients. Chaque envoi est journalisé (table Notification) pour suivre le coût des SMS. */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
  ) {}

  /** Passage saisi hors ligne puis refusé à l'envoi : le client croyait avoir gagné ses points. */
  async offlineTransactionRejected(transactionId: string): Promise<void> {
    const tx = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { customer: true, product: true, station: true },
    });
    if (!tx || tx.status !== 'REJECTED') return;

    const date = tx.occurredAt.toISOString().slice(0, 10).split('-').reverse().join('/');
    const reason = REASONS[tx.rejectionCode ?? ''] ?? 'passage refusé';
    const text =
      `OLA CLUB : votre passage ${tx.product.name} de ${formatXof(tx.amountXof)} du ${date} à ${tx.station.name} n'a pas été validé (${reason}). ` +
      `Aucun point n'a été ajouté. Renseignez-vous à la station.`;
    await this.sendSms(tx.customer.id, tx.customer.phone, 'offline_tx_rejected', text, { transactionId });
  }

  private async sendSms(customerId: string, phone: string, template: string, text: string, payload: Record<string, unknown>): Promise<void> {
    const notification = await this.prisma.notification.create({
      data: { customerId, channel: 'SMS', template, payload: { ...payload, text } as Prisma.InputJsonValue },
    });
    try {
      const { costXof } = await this.sms.send(phone, text);
      await this.prisma.notification.update({ where: { id: notification.id }, data: { status: 'SENT', sentAt: new Date(), costXof } });
    } catch (e) {
      // Un SMS qui échoue ne doit pas bloquer l'enregistrement des passages.
      this.logger.warn(`SMS non envoyé à ${phone} : ${e instanceof Error ? e.message : e}`);
      await this.prisma.notification.update({ where: { id: notification.id }, data: { status: 'FAILED', error: String(e) } });
    }
  }
}
