/**
 * Tests de bout en bout sur une vraie base PostgreSQL.
 * Base utilisée : DATABASE_URL_TEST (par défaut postgresql://ola@localhost:5433/ola_test).
 * Elle est VIDÉE puis remplie avec les données de démonstration à chaque lancement.
 */
const TEST_DB = process.env.DATABASE_URL_TEST ?? 'postgresql://ola@localhost:5433/ola_test';
process.env.DATABASE_URL = TEST_DB;

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../app.module';
import { DEMO, seed } from '../seed/seed';
import { SmsService } from '../sms/sms.service';

class FakeSms extends SmsService {
  sent: { phone: string; text: string }[] = [];
  async send(phone: string, text: string) {
    this.sent.push({ phone, text });
    return {};
  }
  lastCode(phone: string): string {
    const msg = [...this.sent].reverse().find((m) => m.phone === phone);
    const code = msg?.text.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`Aucun SMS pour ${phone}`);
    return code;
  }
}

const ORG = { 'X-Ola-Org': DEMO.orgSlug };
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

describe('OLA STATION : inscription et passages', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const sms = new FakeSms();
  let yao: string; // jeton pompiste
  let mariam: string;

  const http = () => request(app.getHttpServer());
  const asYao = (r: request.Test) => r.set('Authorization', `Bearer ${yao}`);

  async function staffLogin(code: string, pin: string): Promise<string> {
    const res = await http().post('/v1/staff/auth/login').send({ deviceId: DEMO.deviceId, staffCode: code, pin }).expect(200);
    return res.body.accessToken;
  }

  /** Inscription express à la pompe, avec le code SMS lu par le client. */
  async function signupAtPump(phone: string, firstName: string, vehicleType: string, pin = '4827'): Promise<string> {
    await asYao(http().post('/v1/staff/customers/otp')).send({ phone }).expect(202);
    const e164 = '+225' + phone.replace(/\D/g, '').slice(-10);
    const res = await asYao(http().post('/v1/staff/customers'))
      .send({ phone, firstName, vehicleType, pin, otpCode: sms.lastCode(e164), termsAccepted: true })
      .expect(201);
    return res.body.id;
  }

  function pay(customerId: string, productId: string, amountXof: number, customerPin = '4827', extra: Record<string, unknown> = {}) {
    return asYao(http().post('/v1/staff/transactions')).send({
      id: randomUUID(),
      customerId,
      productId,
      amountXof,
      customerPin,
      paymentMethod: 'CASH',
      occurredAt: new Date().toISOString(),
      ...extra,
    });
  }

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
    await seed(prisma);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsService)
      .useValue(sms)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1', { exclude: ['health'] });
    await app.init();

    yao = await staffLogin(DEMO.staff.yao.code, DEMO.staff.yao.pin);
    mariam = await staffLogin(DEMO.staff.mariam.code, DEMO.staff.mariam.pin);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('Connexion du pompiste', () => {
    it('refuse un mauvais PIN', async () => {
      const res = await http().post('/v1/staff/auth/login').send({ deviceId: DEMO.deviceId, staffCode: '104', pin: '0000' }).expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    });

    it('refuse un téléphone non enregistré', async () => {
      await http().post('/v1/staff/auth/login').send({ deviceId: randomUUID(), staffCode: '104', pin: '2580' }).expect(401);
    });

    it('refuse les routes pompiste sans connexion', async () => {
      await http().get('/v1/staff/bootstrap').expect(401);
    });

    it('fournit les données de travail avec le prix du jour', async () => {
      const res = await asYao(http().get('/v1/staff/bootstrap')).expect(200);
      const gasoil = res.body.products.find((p: { code: string }) => p.code === 'GASOIL');
      expect(gasoil.unitPriceXof).toBe(715);
      expect(res.body.nozzles).toHaveLength(6);
    });
  });

  describe('Inscription depuis l’app client', () => {
    const phone = '07 11 22 33 44';
    const e164 = '+2250711223344';
    let accessToken: string;

    it('envoie un code, puis refuse un second envoi dans la minute', async () => {
      await http().post('/v1/customer/auth/otp/request').set(ORG).send({ phone, purpose: 'REGISTER' }).expect(202);
      const res = await http().post('/v1/customer/auth/otp/request').set(ORG).send({ phone }).expect(429);
      expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    });

    it('refuse un mauvais code', async () => {
      const res = await http().post('/v1/customer/auth/otp/verify').set(ORG).send({ phone, code: '000000' === sms.lastCode(e164) ? '111111' : '000000' }).expect(422);
      expect(res.body.code).toBe('OTP_INVALID');
    });

    it('crée le compte avec un PIN solide et donne un QR code', async () => {
      const verify = await http().post('/v1/customer/auth/otp/verify').set(ORG).send({ phone, code: sms.lastCode(e164) }).expect(200);
      const registrationToken = verify.body.registrationToken;
      expect(registrationToken).toBeDefined();

      const weak = await http()
        .post('/v1/customer/auth/register')
        .send({ registrationToken, firstName: 'Kouadio', pin: '1234', termsAccepted: true })
        .expect(422);
      expect(weak.body.code).toBe('PIN_TOO_WEAK');

      const res = await http()
        .post('/v1/customer/auth/register')
        .send({ registrationToken, firstName: 'Kouadio', lastName: 'Bamba', pin: '4827', vehicleType: 'CAR', termsAccepted: true })
        .expect(201);
      accessToken = res.body.accessToken;
      expect(res.body.customer).toMatchObject({ phone: e164, firstName: 'Kouadio', pointsBalance: 0, tier: { current: 'Bronze' } });
      expect(res.body.customer.qrPayload).toMatch(/^OLA1:[0-9a-f]{24}$/);
    });

    it('le pompiste retrouve le client par son QR code', async () => {
      const me = await http().get('/v1/customer/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
      const found = await asYao(http().get('/v1/staff/customers/lookup').query({ qr: me.body.qrPayload })).expect(200);
      expect(found.body).toMatchObject({ displayName: 'Kouadio B.', maskedPhone: '07 11 •• •• 44', vehicleType: 'CAR' });
    });

    it('un jeton client ne donne pas accès aux routes pompiste', async () => {
      await http().get('/v1/staff/bootstrap').set('Authorization', `Bearer ${accessToken}`).expect(401);
    });
  });

  describe('Passage à la pompe : la somme saisie, les litres et les points calculés', () => {
    let awa: string;

    beforeAll(async () => {
      awa = await signupAtPump('07 08 45 12 12', 'Awa', 'TAXI');
    });

    it('refuse une seconde inscription du même numéro, sans envoyer de SMS', async () => {
      const before = sms.sent.length;
      const res = await asYao(http().post('/v1/staff/customers/otp')).send({ phone: '+225 07 08 45 12 12' }).expect(409);
      expect(res.body.code).toBe('PHONE_ALREADY_REGISTERED');
      expect(sms.sent.length).toBe(before);
    });

    it('retrouve le client quel que soit le format du numéro', async () => {
      for (const phone of ['0708451212', '+225 07 08 45 12 12', '07-08-45-12-12']) {
        const res = await asYao(http().get('/v1/staff/customers/lookup').query({ phone })).expect(200);
        expect(res.body.id).toBe(awa);
      }
    });

    it('calcule le récapitulatif : Gasoil 10 000 F = 13,99 L et 10 points', async () => {
      const res = await asYao(http().post('/v1/staff/transactions/quote'))
        .send({ customerId: awa, productId: DEMO.products.gasoil, amountXof: 10_000 })
        .expect(200);
      expect(res.body).toEqual({ amountXof: 10_000, liters: 13.99, unitPriceXof: 715, points: 10, countsAsVisit: true, warnings: [] });
    });

    it('refuse une somme à virgule ou nulle', async () => {
      await pay(awa, DEMO.products.gasoil, 2500.5).expect(422);
      await pay(awa, DEMO.products.gasoil, 0).expect(422);
    });

    it('enregistre le passage, crédite les points et le registre', async () => {
      const id = randomUUID();
      const res = await pay(awa, DEMO.products.gasoil, 10_000, '4827', { id }).expect(201);
      expect(res.body).toMatchObject({ id, liters: 13.99, pointsAwarded: 10, newBalance: 10, countsAsVisit: true });

      const stored = await prisma.transaction.findUniqueOrThrow({ where: { id } });
      expect(stored.liters?.toString()).toBe('13.99');
      expect(stored.unitPriceXof).toBe(715);
      const ledger = await prisma.pointsLedgerEntry.findMany({ where: { transactionId: id } });
      expect(ledger).toEqual([expect.objectContaining({ type: 'EARN', delta: 10, balanceAfter: 10 })]);
    });

    it('un renvoi du même passage (coupure réseau) ne crée pas de doublon', async () => {
      const id = randomUUID();
      await pay(awa, DEMO.products.super, 5_000, '4827', { id }).expect(201);
      const again = await pay(awa, DEMO.products.super, 5_000, '4827', { id }).expect(200);
      expect(again.body.pointsAwarded).toBe(5);
      expect(await prisma.transaction.count({ where: { id } })).toBe(1);
      expect(await prisma.pointsLedgerEntry.count({ where: { transactionId: id } })).toBe(1);

      const conflict = await pay(awa, DEMO.products.super, 7_000, '4827', { id }).expect(409);
      expect(conflict.body.code).toBe('TRANSACTION_ID_CONFLICT');
    });

    it('un 2e passage dans les 4 h rapporte ses points mais ne compte pas comme visite', async () => {
      const res = await pay(awa, DEMO.products.gasoil, 2_500).expect(201);
      expect(res.body).toMatchObject({ pointsAwarded: 2, countsAsVisit: false });
    });

    it('boutique : points sur la somme, pas de litres', async () => {
      const res = await pay(awa, DEMO.products.boutique, 3_200).expect(201);
      expect(res.body).toMatchObject({ liters: null, pointsAwarded: 6 });
    });

    it('signale le cadeau débloqué en franchissant le seuil', async () => {
      // Solde actuel : 10 + 5 + 2 + 6 = 23. 30 000 F de Gasoil = 30 pts → 53 : la boisson (50) se débloque.
      const res = await pay(awa, DEMO.products.gasoil, 30_000).expect(201);
      expect(res.body.newBalance).toBe(53);
      expect(res.body.unlockedRewards).toEqual([expect.objectContaining({ name: 'Boisson offerte', pointsCost: 50 })]);
    });

    it('le client voit son historique et ses points', async () => {
      // Le client se connecte pour la première fois dans l'app avec le même numéro.
      // (On vieillit le code d'inscription pour ne pas buter sur la limite d'un SMS par minute.)
      await prisma.otpChallenge.updateMany({ where: { phone: '+2250708451212' }, data: { createdAt: new Date(Date.now() - 120_000) } });
      await http().post('/v1/customer/auth/otp/request').set(ORG).send({ phone: '0708451212' }).expect(202);
      const login = await http().post('/v1/customer/auth/otp/verify').set(ORG).send({ phone: '0708451212', code: sms.lastCode('+2250708451212') }).expect(200);
      const auth = { Authorization: `Bearer ${login.body.accessToken}` };

      const points = await http().get('/v1/customer/me/points').set(auth).expect(200);
      expect(points.body.balance).toBe(53);
      expect(points.body.entries[0]).toMatchObject({ type: 'EARN', delta: 30, balanceAfter: 53 });
      expect(points.body.entries[0].label).toContain('Gasoil');

      const history = await http().get('/v1/customer/me/transactions').set(auth).query({ limit: 2 }).expect(200);
      expect(history.body.items).toHaveLength(2);
      expect(history.body.items[0]).toMatchObject({ productName: 'Gasoil', amountXof: 30_000, attendantFirstName: 'Yao', canReview: true });
      const next = await http().get('/v1/customer/me/transactions').set(auth).query({ limit: 2, cursor: history.body.nextCursor }).expect(200);
      expect(next.body.items).toHaveLength(2);
      expect(next.body.items[0].id).not.toBe(history.body.items[1].id);
    });
  });

  describe('Contrôles anti-fraude', () => {
    it('PIN faux : essais restants, puis blocage et alerte au gérant', async () => {
      const fanta = await signupAtPump('05 44 55 66 77', 'Fanta', 'CAR');
      const first = await pay(fanta, DEMO.products.super, 5_000, '9999').expect(422);
      expect(first.body).toMatchObject({ code: 'PIN_INVALID', details: { attemptsLeft: 2 } });
      await pay(fanta, DEMO.products.super, 5_000, '9999').expect(422);
      const third = await pay(fanta, DEMO.products.super, 5_000, '9999').expect(422);
      expect(third.body.code).toBe('PIN_LOCKED');

      // Même avec le bon PIN, le compte reste bloqué quelques minutes.
      const locked = await pay(fanta, DEMO.products.super, 5_000, '4827').expect(422);
      expect(locked.body.code).toBe('PIN_LOCKED');
      expect(await prisma.transaction.count({ where: { customerId: fanta } })).toBe(0);
      expect(await prisma.fraudAlert.count({ where: { customerId: fanta, type: 'PIN_FAILED_REPEATED' } })).toBe(1);
    });

    it('un pompiste ne peut pas créditer son propre numéro', async () => {
      // Mariam inscrit Yao comme client, puis Yao essaie de se créditer lui-même.
      await http().post('/v1/staff/customers/otp').set('Authorization', `Bearer ${mariam}`).send({ phone: '0700000104' }).expect(202);
      const created = await http()
        .post('/v1/staff/customers')
        .set('Authorization', `Bearer ${mariam}`)
        .send({ phone: '0700000104', firstName: 'Yao', vehicleType: 'MOTO', pin: '4827', otpCode: sms.lastCode('+2250700000104'), termsAccepted: true })
        .expect(201);

      const res = await pay(created.body.id, DEMO.products.super, 5_000).expect(422);
      expect(res.body.code).toBe('SELF_CREDIT_FORBIDDEN');
      const alert = await prisma.fraudAlert.findFirstOrThrow({ where: { type: 'SELF_CREDIT_ATTEMPT' } });
      expect(alert).toMatchObject({ severity: 'CRITICAL', staffId: DEMO.staff.yao.id });
    });

    it('refuse une quantité impossible pour une moto', async () => {
      const moussa = await signupAtPump('01 02 03 04 06', 'Moussa', 'MOTO');
      await pay(moussa, DEMO.products.super, 13_000).expect(201); // 14,86 L : accepté
      const res = await pay(moussa, DEMO.products.super, 20_000).expect(422); // 22,86 L > 15 L
      expect(res.body.code).toBe('VEHICLE_CAP_EXCEEDED');
    });

    it('des passages simultanés pour un même client gardent un solde exact', async () => {
      const ali = await signupAtPump('07 99 88 77 66', 'Ali', 'TRUCK');
      await Promise.all([1, 2, 3, 4, 5].map(() => pay(ali, DEMO.products.gasoil, 10_000).expect(201)));
      const customer = await prisma.customer.findUniqueOrThrow({ where: { id: ali } });
      const sum = await prisma.pointsLedgerEntry.aggregate({ where: { customerId: ali }, _sum: { delta: true } });
      expect(customer.pointsBalance).toBe(50);
      expect(sum._sum.delta).toBe(50);
    });
  });

  describe('Passages saisis hors ligne', () => {
    it('valide les bons, rejette les PIN faux, et reconnaît les renvois', async () => {
      const ibrahim = await signupAtPump('07 12 34 56 78', 'Ibrahim', 'CAR');
      const good = { id: randomUUID(), customerId: ibrahim, productId: DEMO.products.gasoil, amountXof: 5_000, customerPin: '4827', occurredAt: minutesAgo(120) };
      const badPin = { ...good, id: randomUUID(), customerPin: '9999', occurredAt: minutesAgo(90) };
      const unknown = { ...good, id: randomUUID(), customerId: randomUUID() };

      const res = await asYao(http().post('/v1/staff/transactions/sync')).send({ items: [good, badPin, unknown] }).expect(200);
      expect(res.body.results).toEqual([
        expect.objectContaining({ id: good.id, status: 'VALIDATED', result: expect.objectContaining({ syncedLate: true, pointsAwarded: 5 }) }),
        expect.objectContaining({ id: badPin.id, status: 'REJECTED', error: expect.objectContaining({ code: 'PIN_INVALID' }) }),
        expect.objectContaining({ id: unknown.id, status: 'REJECTED', error: expect.objectContaining({ code: 'CUSTOMER_NOT_FOUND' }) }),
      ]);

      // Le passage au PIN faux est conservé (le gérant le voit), sans points.
      const rejected = await prisma.transaction.findUniqueOrThrow({ where: { id: badPin.id } });
      expect(rejected).toMatchObject({ status: 'REJECTED', rejectionCode: 'PIN_INVALID', pointsAwarded: 0 });
      expect(await prisma.fraudAlert.count({ where: { type: 'OFFLINE_PIN_INVALID', transactionId: badPin.id } })).toBe(1);
      expect(await prisma.fraudAlert.count({ where: { type: 'LATE_SYNC', transactionId: good.id } })).toBe(1);

      // Renvoi du même lot : rien n'est compté deux fois.
      const again = await asYao(http().post('/v1/staff/transactions/sync')).send({ items: [good, badPin] }).expect(200);
      expect(again.body.results.map((r: { status: string }) => r.status)).toEqual(['DUPLICATE', 'REJECTED']);
      expect((await prisma.customer.findUniqueOrThrow({ where: { id: ibrahim } })).pointsBalance).toBe(5);
    });

    it('accepte un passage hors ligne désigné par le numéro ou le QR du client', async () => {
      const awa = await prisma.customer.findFirstOrThrow({ where: { phone: '+2250708451212' } });
      const base = { productId: DEMO.products.super, amountXof: 2_000, customerPin: '4827', occurredAt: minutesAgo(10) };
      const res = await asYao(http().post('/v1/staff/transactions/sync'))
        .send({ items: [
          { ...base, id: randomUUID(), customerPhone: '07 08 45 12 12' },
          { ...base, id: randomUUID(), customerQr: `OLA1:${awa.qrToken}` },
          { ...base, id: randomUUID(), customerPhone: '0799999999' },
        ] })
        .expect(200);
      expect(res.body.results.map((r: { status: string }) => r.status)).toEqual(['VALIDATED', 'VALIDATED', 'REJECTED']);
      expect(res.body.results[2].error.code).toBe('CUSTOMER_NOT_FOUND');
    });

    it('refuse un passage daté dans le futur', async () => {
      const awa = await prisma.customer.findFirstOrThrow({ where: { phone: '+2250708451212' } });
      const res = await pay(awa.id, DEMO.products.gasoil, 5_000, '4827', { occurredAt: new Date(Date.now() + 3_600_000).toISOString() }).expect(422);
      expect(res.body.code).toBe('OCCURRED_AT_INVALID');
    });
  });

  describe('Espace client : cadeaux, offres, avis', () => {
    let auth: { Authorization: string };
    let lastTxId: string;

    beforeAll(async () => {
      await prisma.otpChallenge.updateMany({ where: { phone: '+2250708451212' }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
      await http().post('/v1/customer/auth/otp/request').set(ORG).send({ phone: '0708451212' }).expect(202);
      const login = await http().post('/v1/customer/auth/otp/verify').set(ORG).send({ phone: '0708451212', code: sms.lastCode('+2250708451212') }).expect(200);
      auth = { Authorization: `Bearer ${login.body.accessToken}` };
      const history = await http().get('/v1/customer/me/transactions').set(auth).expect(200);
      lastTxId = history.body.items[0].id;
    });

    it('montre tout le catalogue, avec les points qui manquent', async () => {
      const res = await http().get('/v1/customer/rewards').set(auth).expect(200);
      const byName = Object.fromEntries(res.body.map((r: { name: string }) => [r.name, r]));
      expect(byName['Boisson offerte']).toMatchObject({ pointsCost: 50, available: true, pointsMissing: 0 });
      expect(byName['Lavage offert'].available).toBe(false);
      expect(byName['Lavage offert'].pointsMissing).toBeGreaterThan(0);
    });

    it('montre les offres et événements de son niveau, pas ceux réservés aux Gold', async () => {
      const res = await http().get('/v1/customer/announcements').set(auth).expect(200);
      const titles = res.body.map((a: { title: string }) => a.title);
      expect(titles).toEqual(expect.arrayContaining(['Match sur grand écran', 'Lavage à -20 % le mardi']));
      expect(titles).not.toContain('Soirée des membres Gold');
      const events = await http().get('/v1/customer/announcements').set(auth).query({ kind: 'EVENT' }).expect(200);
      expect(events.body.every((a: { kind: string }) => a.kind === 'EVENT')).toBe(true);
    });

    it('enregistre un avis privé, une seule fois par passage, avec alerte si la note est basse', async () => {
      const res = await http()
        .post('/v1/customer/reviews')
        .set(auth)
        .send({ transactionId: lastTxId, rating: 2, tags: ['proprete'], comment: 'Toilettes fermées.' })
        .expect(201);
      expect(res.body).toMatchObject({ rating: 2, status: 'NEW' });
      const review = await prisma.review.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(review.attendantId).toBe(DEMO.staff.yao.id);
      expect(await prisma.fraudAlert.count({ where: { type: 'LOW_RATING', transactionId: lastTxId } })).toBe(1);

      const again = await http().post('/v1/customer/reviews').set(auth).send({ transactionId: lastTxId, rating: 5 }).expect(409);
      expect(again.body.code).toBe('REVIEW_NOT_ALLOWED');

      const history = await http().get('/v1/customer/me/transactions').set(auth).expect(200);
      expect(history.body.items.find((t: { id: string }) => t.id === lastTxId).canReview).toBe(false);
    });

    it('refuse de noter le passage d’un autre client', async () => {
      const other = await prisma.transaction.findFirstOrThrow({ where: { customer: { firstName: 'Ali' } } });
      await http().post('/v1/customer/reviews').set(auth).send({ transactionId: other.id, rating: 5 }).expect(404);
    });

    it('refuse une note hors de 1 à 5, avec un message en français', async () => {
      const res = await http().post('/v1/customer/reviews').set(auth).send({ transactionId: lastTxId, rating: 6 }).expect(422);
      expect(res.body.message).toBe('Choisissez une note de 1 à 5');
    });
  });

  describe('SMS au client quand un passage hors ligne est refusé', () => {
    it('prévient le client une seule fois', async () => {
      const awa = await prisma.customer.findFirstOrThrow({ where: { phone: '+2250708451212' } });
      const item = { id: randomUUID(), customerId: awa.id, productId: DEMO.products.super, amountXof: 5_000, customerPin: '1111', occurredAt: minutesAgo(20) };
      const before = sms.sent.filter((m) => m.phone === awa.phone).length;

      await asYao(http().post('/v1/staff/transactions/sync')).send({ items: [item] }).expect(200);
      const mine = sms.sent.filter((m) => m.phone === awa.phone);
      expect(mine.length).toBe(before + 1);
      expect(mine[mine.length - 1].text).toMatch(/Super de 5\u202f000 F .* n'a pas été validé \(code secret incorrect\)/);
      expect(await prisma.notification.count({ where: { customerId: awa.id, template: 'offline_tx_rejected', status: 'SENT' } })).toBe(1);

      // Renvoi du même passage : pas de second SMS.
      await asYao(http().post('/v1/staff/transactions/sync')).send({ items: [item] }).expect(200);
      expect(sms.sent.filter((m) => m.phone === awa.phone).length).toBe(before + 1);
    });
  });

  describe('Remise des cadeaux à la pompe', () => {
    let ali: { id: string; pointsBalance: number };
    let boisson: string;
    let lavage: string;
    const give = (customerId: string, rewardId: string, customerPin = '4827') =>
      asYao(http().post('/v1/staff/redemptions')).send({ customerId, rewardId, customerPin });

    beforeAll(async () => {
      ali = await prisma.customer.findFirstOrThrow({ where: { firstName: 'Ali' } }); // 50 points
      boisson = (await prisma.reward.findFirstOrThrow({ where: { name: 'Boisson offerte' } })).id;
      lavage = (await prisma.reward.findFirstOrThrow({ where: { name: 'Lavage offert' } })).id;
    });

    it('refuse un cadeau trop cher pour le solde du client', async () => {
      const res = await give(ali.id, lavage).expect(422);
      expect(res.body).toMatchObject({ code: 'INSUFFICIENT_POINTS', message: 'Il manque 150 points au client pour ce cadeau.' });
    });

    it('refuse un PIN faux sans retirer de points', async () => {
      const res = await give(ali.id, boisson, '9999').expect(422);
      expect(res.body).toMatchObject({ code: 'PIN_INVALID', details: { attemptsLeft: 2 } });
      expect((await prisma.customer.findUniqueOrThrow({ where: { id: ali.id } })).pointsBalance).toBe(50);
    });

    it('remet le cadeau : points retirés, registre, journal d’audit', async () => {
      const res = await give(ali.id, boisson).expect(201);
      expect(res.body).toMatchObject({ rewardName: 'Boisson offerte', pointsSpent: 50, newBalance: 0 });
      const entry = await prisma.pointsLedgerEntry.findFirstOrThrow({ where: { redemptionId: res.body.redemptionId } });
      expect(entry).toMatchObject({ type: 'REDEEM', delta: -50, balanceAfter: 0, createdById: DEMO.staff.yao.id });
      expect(await prisma.auditLog.count({ where: { action: 'reward.redeem', entityId: res.body.redemptionId } })).toBe(1);
      const sum = await prisma.pointsLedgerEntry.aggregate({ where: { customerId: ali.id }, _sum: { delta: true } });
      expect(sum._sum.delta).toBe(0);
      // Le compteur de PIN faux est remis à zéro par le bon PIN.
      expect((await prisma.customer.findUniqueOrThrow({ where: { id: ali.id } })).pinFailedCount).toBe(0);
    });

    it('applique le stock et la limite par client', async () => {
      await prisma.reward.update({ where: { id: boisson }, data: { maxPerCustomer: 1 } });
      await pay(ali.id, DEMO.products.gasoil, 50_000).expect(201); // +50 pts
      const limited = await give(ali.id, boisson).expect(422);
      expect(limited.body.code).toBe('REWARD_UNAVAILABLE');
      await prisma.reward.update({ where: { id: boisson }, data: { maxPerCustomer: null, stock: 0 } });
      const empty = await give(ali.id, boisson).expect(422);
      expect(empty.body.message).toBe('Ce cadeau est épuisé. Prévenez le gérant.');
      await prisma.reward.update({ where: { id: boisson }, data: { stock: 5 } });
      await give(ali.id, boisson).expect(201);
      expect((await prisma.reward.findUniqueOrThrow({ where: { id: boisson } })).stock).toBe(4);
    });

    it('un pompiste ne peut pas se remettre un cadeau à lui-même', async () => {
      const yaoClient = await prisma.customer.findFirstOrThrow({ where: { phone: DEMO.staff.yao.phone } });
      await prisma.customer.update({ where: { id: yaoClient.id }, data: { pointsBalance: 100 } });
      const res = await give(yaoClient.id, boisson).expect(422);
      expect(res.body.code).toBe('SELF_CREDIT_FORBIDDEN');
    });

    it('le client voit le cadeau retiré dans ses mouvements de points', async () => {
      const awa = await prisma.customer.findFirstOrThrow({ where: { phone: '+2250708451212' } });
      const before = awa.pointsBalance;
      await prisma.reward.update({ where: { id: boisson }, data: { stock: null } });
      await give(awa.id, boisson).expect(201);
      await prisma.otpChallenge.updateMany({ where: { phone: awa.phone }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
      await http().post('/v1/customer/auth/otp/request').set(ORG).send({ phone: '0708451212' }).expect(202);
      const login = await http().post('/v1/customer/auth/otp/verify').set(ORG).send({ phone: '0708451212', code: sms.lastCode(awa.phone) }).expect(200);
      const points = await http().get('/v1/customer/me/points').set('Authorization', `Bearer ${login.body.accessToken}`).expect(200);
      expect(points.body.balance).toBe(before - 50);
      expect(points.body.entries[0]).toMatchObject({ type: 'REDEEM', delta: -50, label: 'Boisson offerte' });
    });
  });

  describe('Séparation des enseignes', () => {
    it('un pompiste d’Ola Latrie ne voit pas les clients d’une autre enseigne', async () => {
      const other = await prisma.organization.create({ data: { name: 'Autre enseigne', slug: 'autre' } });
      await prisma.customer.create({
        data: {
          organizationId: other.id,
          phone: '+2250766554433',
          firstName: 'Client',
          qrToken: 'autre-qr-token',
          pinHash: 'x',
          termsAcceptedAt: new Date(),
          signupChannel: 'ADMIN',
        },
      });
      const res = await asYao(http().get('/v1/staff/customers/lookup').query({ phone: '0766554433' })).expect(404);
      expect(res.body.code).toBe('CUSTOMER_NOT_FOUND');
      await asYao(http().get('/v1/staff/customers/lookup').query({ qr: 'OLA1:autre-qr-token' })).expect(404);
    });
  });
});
