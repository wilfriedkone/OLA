/**
 * Back-office du gérant : tests de bout en bout sur une vraie base PostgreSQL (DATABASE_URL_TEST).
 * La base est vidée puis remplie avec les données de démonstration.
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
    const code = [...this.sent].reverse().find((m) => m.phone === phone)?.text.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`Aucun SMS pour ${phone}`);
    return code;
  }
}

const today = () => new Date().toISOString().slice(0, 10);

describe('Back-office du gérant', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const sms = new FakeSms();
  let admin: string;
  let yao: string;
  let awa: string;
  const tx: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const staffLogin = async (code: string, pin: string, deviceId = DEMO.deviceId) =>
    (await http().post('/v1/staff/auth/login').send({ deviceId, staffCode: code, pin }).expect(200)).body.accessToken as string;
  const pay = (customerId: string, productId: string, amountXof: number, id: string = randomUUID()) =>
    http().post('/v1/staff/transactions').set(as(yao)).send({ id, customerId, productId, amountXof, customerPin: '4827', occurredAt: new Date().toISOString() });

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
    await seed(prisma);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SmsService).useValue(sms).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1', { exclude: ['health'] });
    await app.init();

    // Activité de la journée : Awa inscrite à la pompe par Yao, 3 passages, 1 avis négatif.
    yao = await staffLogin(DEMO.staff.yao.code, DEMO.staff.yao.pin);
    await http().post('/v1/staff/customers/otp').set(as(yao)).send({ phone: '0708451212' }).expect(202);
    awa = (
      await http()
        .post('/v1/staff/customers')
        .set(as(yao))
        .send({ phone: '0708451212', firstName: 'Awa', lastName: 'Koné', vehicleType: 'TAXI', pin: '4827', otpCode: sms.lastCode('+2250708451212'), termsAccepted: true })
        .expect(201)
    ).body.id;
    for (const [key, product, amount] of [['gasoil', DEMO.products.gasoil, 10_000], ['super', DEMO.products.super, 5_000], ['boutique', DEMO.products.boutique, 3_200]] as const) {
      tx[key] = randomUUID();
      await pay(awa, product, amount, tx[key]).expect(201);
    }
    await prisma.otpChallenge.updateMany({ data: { createdAt: new Date(Date.now() - 3_600_000) } });
    await http().post('/v1/customer/auth/otp/request').set('X-Ola-Org', DEMO.orgSlug).send({ phone: '0708451212' }).expect(202);
    const client = await http().post('/v1/customer/auth/otp/verify').set('X-Ola-Org', DEMO.orgSlug).send({ phone: '0708451212', code: sms.lastCode('+2250708451212') }).expect(200);
    await http().post('/v1/customer/reviews').set(as(client.body.accessToken)).send({ transactionId: tx.super, rating: 2, tags: ['proprete'], comment: 'Toilettes fermées.' }).expect(201);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('Connexion', () => {
    it('refuse un mauvais mot de passe', async () => {
      const res = await http().post('/v1/admin/auth/login').send({ phone: '0700000100', password: 'faux' }).expect(401);
      expect(res.body.message).toBe('Numéro ou mot de passe incorrect.');
    });

    it('connecte le gérant et renvoie sa station', async () => {
      const res = await http().post('/v1/admin/auth/login').send({ phone: '07 00 00 01 00', password: DEMO.staff.manager.password }).expect(200);
      admin = res.body.accessToken;
      expect(res.body.user).toMatchObject({ firstName: 'Gérant', role: 'MANAGER', station: { name: 'Ola Latrie' } });
      const me = await http().get('/v1/admin/me').set(as(admin)).expect(200);
      expect(me.body.stations).toEqual([{ id: DEMO.stationId, name: 'Ola Latrie' }]);
    });

    it('bloque le numéro après 5 mots de passe faux', async () => {
      for (let i = 0; i < 5; i++) await http().post('/v1/admin/auth/login').send({ phone: '0500000105', password: 'faux' }).expect(401);
      await http().post('/v1/admin/auth/login').send({ phone: '0500000105', password: 'faux' }).expect(429);
    });

    it('refuse les jetons pompiste et client sur le back-office', async () => {
      await http().get('/v1/admin/dashboard').set(as(yao)).expect(401);
      await http().get('/v1/admin/dashboard').expect(401);
    });

    it('un gérant ne peut pas consulter une autre station', async () => {
      const res = await http().get('/v1/admin/dashboard').set(as(admin)).query({ stationId: randomUUID() }).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  });

  describe('Tableau de bord', () => {
    it('résume la journée : clients, passages, volumes, points, avis, alertes, pompistes', async () => {
      const res = await http().get('/v1/admin/dashboard').set(as(admin)).expect(200);
      const d = res.body;
      expect(d.customers).toMatchObject({ total: 1, new: 1, active: 1 });
      expect(d.passages.total).toBe(3);
      expect(d.amountXof).toBe(18_200);
      expect(d.fuelLiters).toBeCloseTo(13.99 + 5.71, 2);
      expect(d.byProduct.map((p: { name: string }) => p.name)).toEqual(['Super', 'Gasoil', 'Boutique']);
      expect(d.points).toMatchObject({ earned: 21, redeemed: 0 });
      expect(d.reviews).toMatchObject({ count: 1, average: 2, toProcess: 1 });
      expect(d.alerts.open).toBeGreaterThanOrEqual(1);
      expect(d.daily).toHaveLength(7);
      expect(d.daily[6]).toMatchObject({ day: today(), passages: 3, amountXof: 18_200 });
      expect(d.attendants[0]).toMatchObject({ name: 'Yao K.', passages: 3, signups: 1, averageRating: 2 });
    });
  });

  describe('Passages', () => {
    it('liste et filtre les passages', async () => {
      const all = await http().get('/v1/admin/transactions').set(as(admin)).expect(200);
      expect(all.body.total).toBe(3);
      const gasoil = await http().get('/v1/admin/transactions').set(as(admin)).query({ productId: DEMO.products.gasoil }).expect(200);
      expect(gasoil.body.items).toEqual([expect.objectContaining({ product: 'Gasoil', amountXof: 10_000, liters: 13.99, attendant: 'Yao K.', customer: expect.objectContaining({ name: 'Awa Koné', phone: '07 08 45 12 12' }) })]);
      const search = await http().get('/v1/admin/transactions').set(as(admin)).query({ q: 'awa' }).expect(200);
      expect(search.body.total).toBe(3);
    });

    it('annule un passage : points retirés, écriture inverse, journal d’audit', async () => {
      const res = await http().post(`/v1/admin/transactions/${tx.gasoil}/cancel`).set(as(admin)).send({ reason: 'Erreur de saisie du pompiste' }).expect(201);
      expect(res.body).toMatchObject({ status: 'CANCELLED', pointsRemoved: 10, newBalance: 11 });
      const reversal = await prisma.pointsLedgerEntry.findFirstOrThrow({ where: { transactionId: tx.gasoil, type: 'REVERSAL' } });
      expect(reversal).toMatchObject({ delta: -10, balanceAfter: 11, reason: 'Erreur de saisie du pompiste' });
      expect(await prisma.auditLog.count({ where: { action: 'transaction.cancel', entityId: tx.gasoil } })).toBe(1);
      await http().post(`/v1/admin/transactions/${tx.gasoil}/cancel`).set(as(admin)).send({ reason: 'Encore' }).expect(409);
    });

    it('exige un motif', async () => {
      const res = await http().post(`/v1/admin/transactions/${tx.super}/cancel`).set(as(admin)).send({}).expect(422);
      expect(res.body.message).toBe('Indiquez ce champ.');
    });

    it('refuse d’annuler si les points ont déjà été dépensés', async () => {
      await prisma.customer.update({ where: { id: awa }, data: { pointsBalance: 2 } });
      const res = await http().post(`/v1/admin/transactions/${tx.super}/cancel`).set(as(admin)).send({ reason: 'Test' }).expect(409);
      expect(res.body.code).toBe('INSUFFICIENT_POINTS');
      await prisma.customer.update({ where: { id: awa }, data: { pointsBalance: 11 } });
    });
  });

  describe('Clients', () => {
    it('recherche par nom ou numéro et affiche la fiche', async () => {
      const byPhone = await http().get('/v1/admin/customers').set(as(admin)).query({ q: '07 08 45' }).expect(200);
      // La seule visite comptée (Gasoil) vient d'être annulée ; les 2 autres passages ont eu lieu dans les 4 h.
      expect(byPhone.body.items[0]).toMatchObject({ name: 'Awa Koné', pointsBalance: 11, visits: 0, signupChannel: 'ATTENDANT_APP' });
      const byName = await http().get('/v1/admin/customers').set(as(admin)).query({ q: 'kon' }).expect(200);
      expect(byName.body.total).toBe(1);
      const detail = await http().get(`/v1/admin/customers/${awa}`).set(as(admin)).expect(200);
      expect(detail.body).toMatchObject({ name: 'Awa Koné', registeredBy: 'Yao K.', tier: { current: 'Bronze' } });
      expect(detail.body.ledger[0]).toMatchObject({ type: 'REVERSAL', delta: -10 });
      expect(detail.body.reviews[0]).toMatchObject({ rating: 2, attendant: 'Yao' });
    });

    it('bloque un client : plus de passage possible ; puis le débloque', async () => {
      await http().patch(`/v1/admin/customers/${awa}/status`).set(as(admin)).send({ status: 'BLOCKED', reason: 'Fraude suspectée' }).expect(200);
      const refused = await pay(awa, DEMO.products.super, 5_000).expect(422);
      expect(refused.body.code).toBe('CUSTOMER_INACTIVE');
      await http().patch(`/v1/admin/customers/${awa}/status`).set(as(admin)).send({ status: 'ACTIVE' }).expect(200);
      await pay(awa, DEMO.products.super, 2_000).expect(201);
    });
  });

  describe('Avis et alertes', () => {
    it('filtre les avis négatifs et les traite', async () => {
      const res = await http().get('/v1/admin/reviews').set(as(admin)).query({ maxRating: 2 }).expect(200);
      expect(res.body.items).toEqual([expect.objectContaining({ rating: 2, comment: 'Toilettes fermées.', attendant: 'Yao K.', status: 'NEW' })]);
      const id = res.body.items[0].id;
      await http().patch(`/v1/admin/reviews/${id}`).set(as(admin)).send({ status: 'RESOLVED', internalNote: 'Toilettes réparées, client rappelé.' }).expect(200);
      const after = await http().get('/v1/admin/reviews').set(as(admin)).query({ status: 'RESOLVED' }).expect(200);
      expect(after.body.items[0]).toMatchObject({ status: 'RESOLVED', handledBy: 'Gérant', internalNote: 'Toilettes réparées, client rappelé.' });
    });

    it('liste les alertes ouvertes avec un libellé clair, puis les ferme', async () => {
      const res = await http().get('/v1/admin/alerts').set(as(admin)).expect(200);
      const low = res.body.items.find((a: { type: string }) => a.type === 'LOW_RATING');
      expect(low).toMatchObject({ label: 'Avis négatif', staff: 'Yao K.', customer: expect.objectContaining({ name: 'Awa Koné' }) });
      await http().patch(`/v1/admin/alerts/${low.id}`).set(as(admin)).send({ status: 'CLOSED' }).expect(200);
      const open = await http().get('/v1/admin/alerts').set(as(admin)).expect(200);
      expect(open.body.items.find((a: { id: string }) => a.id === low.id)).toBeUndefined();
    });
  });

  describe('Prix, cadeaux, offres', () => {
    it('change le prix du gasoil : les nouveaux passages utilisent le nouveau prix', async () => {
      const before = await http().get('/v1/admin/prices').set(as(admin)).expect(200);
      expect(before.body.find((p: { code: string }) => p.code === 'GASOIL').currentPriceXof).toBe(715);
      await http().post('/v1/admin/prices').set(as(admin)).send({ productId: DEMO.products.gasoil, unitPriceXof: 730 }).expect(201);
      const quote = await http().post('/v1/staff/transactions/quote').set(as(yao)).send({ customerId: awa, productId: DEMO.products.gasoil, amountXof: 10_000 }).expect(200);
      expect(quote.body).toMatchObject({ unitPriceXof: 730, liters: 13.7 });
      const after = await http().get('/v1/admin/prices').set(as(admin)).expect(200);
      expect(after.body.find((p: { code: string }) => p.code === 'GASOIL').history[0]).toMatchObject({ unitPriceXof: 730, setBy: 'Gérant' });
      await http().post('/v1/admin/prices').set(as(admin)).send({ productId: DEMO.products.boutique, unitPriceXof: 500 }).expect(422);
    });

    it('crée et modifie un cadeau', async () => {
      const r = await http().post('/v1/admin/rewards').set(as(admin)).send({ name: 'Vidange -50 %', pointsCost: 400, stock: 10, maxPerCustomer: 1 }).expect(201);
      await http().patch(`/v1/admin/rewards/${r.body.id}`).set(as(admin)).send({ pointsCost: 350, active: false }).expect(200);
      const list = await http().get('/v1/admin/rewards').set(as(admin)).expect(200);
      expect(list.body.find((x: { id: string }) => x.id === r.body.id)).toMatchObject({ pointsCost: 350, active: false, redeemed: 0 });
    });

    it('un brouillon n’est pas visible des clients ; publié, il l’est', async () => {
      const a = await http().post('/v1/admin/announcements').set(as(admin)).send({ kind: 'OFFER', title: 'Super à prix doux le jeudi', body: 'Doubles points sur le Super tous les jeudis.' }).expect(201);
      expect(a.body.status).toBe('DRAFT');
      const visible = async () => (await prisma.announcement.findUniqueOrThrow({ where: { id: a.body.id } })).status;
      expect(await visible()).toBe('DRAFT');
      await http().post(`/v1/admin/announcements/${a.body.id}/publish`).set(as(admin)).send({}).expect(201);
      expect(await visible()).toBe('PUBLISHED');
      await http().post(`/v1/admin/announcements/${a.body.id}/archive`).set(as(admin)).send({}).expect(201);
      expect(await visible()).toBe('ARCHIVED');
    });
  });

  describe('Paramètres de fidélité', () => {
    it('nouvelle règle : 2 points par 1 000 F de carburant, l’ancienne est désactivée', async () => {
      await http().post('/v1/admin/loyalty/rules').set(as(admin)).send({ category: 'FUEL', points: 2, per: 1000 }).expect(201);
      const cfg = await http().get('/v1/admin/loyalty').set(as(admin)).expect(200);
      const fuel = cfg.body.rules.filter((r: { category: string }) => r.category === 'FUEL');
      expect(fuel.filter((r: { active: boolean }) => r.active)).toEqual([expect.objectContaining({ points: 2, per: 1000 })]);
      const quote = await http().post('/v1/staff/transactions/quote').set(as(yao)).send({ customerId: awa, productId: DEMO.products.super, amountXof: 10_000 }).expect(200);
      expect(quote.body.points).toBe(20);
    });

    it('modifie les plafonds et les seuils de niveaux', async () => {
      await http().put('/v1/admin/loyalty/settings').set(as(admin)).send({ minVisitAmountXof: 3000, vehicleLiterCaps: { MOTO: 12, CAR: 80, TAXI: 90, MINIBUS: 150, TRUCK: 600, OTHER: 100 } }).expect(200);
      const tiers = await http()
        .put('/v1/admin/loyalty/tiers')
        .set(as(admin))
        .send({ tiers: [{ name: 'Bronze', minPoints: 0 }, { name: 'Argent', minPoints: 300 }, { name: 'Or', minPoints: 1000 }] })
        .expect(200);
      expect(tiers.body.map((t: { name: string; rank: number }) => `${t.rank}:${t.name}`)).toEqual(['1:Bronze', '2:Argent', '3:Or']);
      const bad = await http().put('/v1/admin/loyalty/tiers').set(as(admin)).send({ tiers: [{ name: 'Argent', minPoints: 300 }] }).expect(422);
      expect(bad.body.message).toBe('Le premier niveau doit commencer à 0 point.');
      const cfg = await http().get('/v1/admin/loyalty').set(as(admin)).expect(200);
      expect(cfg.body.settings).toMatchObject({ minVisitAmountXof: 3000, vehicleLiterCaps: expect.objectContaining({ MOTO: 12 }) });
    });
  });

  describe('Personnel et téléphones', () => {
    it('crée un pompiste qui peut se connecter, refuse un code déjà pris', async () => {
      await http().post('/v1/admin/staff').set(as(admin)).send({ firstName: 'Koffi', lastName: 'B.', phone: '0101020304', staffCode: '106', pin: '5937' }).expect(201);
      await staffLogin('106', '5937');
      const dup = await http().post('/v1/admin/staff').set(as(admin)).send({ firstName: 'Autre', lastName: 'X', phone: '0101020399', staffCode: '106', pin: '5937' }).expect(409);
      expect(dup.body.message).toBe('Le code personnel 106 est déjà utilisé.');
    });

    it('un gérant ne crée pas un autre gérant', async () => {
      await http().post('/v1/admin/staff').set(as(admin)).send({ firstName: 'G', lastName: 'B', phone: '0101020388', staffCode: '199', pin: '5937', role: 'MANAGER' }).expect(403);
    });

    it('déclare le numéro d’un proche : le pompiste ne peut plus le créditer', async () => {
      await http().patch(`/v1/admin/staff/${DEMO.staff.yao.id}`).set(as(admin)).send({ blockedPhones: ['07 08 45 12 12'] }).expect(200);
      const res = await pay(awa, DEMO.products.super, 2_000).expect(422);
      expect(res.body.code).toBe('SELF_CREDIT_FORBIDDEN');
      const staff = await http().get('/v1/admin/staff').set(as(admin)).expect(200);
      expect(staff.body.find((s: { staffCode: string }) => s.staffCode === '104').blockedPhones).toEqual(['07 08 45 12 12']);
      await http().patch(`/v1/admin/staff/${DEMO.staff.yao.id}`).set(as(admin)).send({ blockedPhones: [] }).expect(200);
    });

    it('désactive un pompiste : il ne peut plus se connecter', async () => {
      const koffi = await prisma.staffUser.findFirstOrThrow({ where: { staffCode: '106' } });
      await http().patch(`/v1/admin/staff/${koffi.id}`).set(as(admin)).send({ active: false }).expect(200);
      await http().post('/v1/staff/auth/login').send({ deviceId: DEMO.deviceId, staffCode: '106', pin: '5937' }).expect(401);
    });

    it('enrôle un téléphone, puis le désactive (perdu ou volé)', async () => {
      const d = await http().post('/v1/admin/devices').set(as(admin)).send({ name: 'Téléphone pompes 4-6' }).expect(201);
      await staffLogin(DEMO.staff.mariam.code, DEMO.staff.mariam.pin, d.body.id);
      await http().patch(`/v1/admin/devices/${d.body.id}`).set(as(admin)).send({ active: false }).expect(200);
      await http().post('/v1/staff/auth/login').send({ deviceId: d.body.id, staffCode: DEMO.staff.mariam.code, pin: DEMO.staff.mariam.pin }).expect(401);
    });
  });

  describe('Exports', () => {
    it('exporte les passages en CSV lisible par Excel', async () => {
      const res = await http().get('/v1/admin/exports/transactions').set(as(admin)).expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('ola-transactions-');
      expect(res.text.charCodeAt(0)).toBe(0xfeff);
      const lines = res.text.trim().split('\r\n');
      expect(lines[0]).toContain('Date;Station;Client;Téléphone;Produit;Somme (F);Litres');
      expect(lines.some((l) => l.includes('Gasoil;10000;13,99') && l.includes('CANCELLED'))).toBe(true);
    });

    it('exporte les clients et les avis', async () => {
      const customers = await http().get('/v1/admin/exports/customers').set(as(admin)).expect(200);
      expect(customers.text).toContain('Awa;Koné;07 08 45 12 12');
      const reviews = await http().get('/v1/admin/exports/reviews').set(as(admin)).expect(200);
      expect(reviews.text).toContain('Toilettes fermées.');
    });
  });
});
