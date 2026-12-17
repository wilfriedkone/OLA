/**
 * Fin de service et relevé des compteurs : tests de bout en bout sur PostgreSQL (DATABASE_URL_TEST).
 */
const TEST_DB = process.env.DATABASE_URL_TEST ?? 'postgresql://ola@localhost:5433/ola_test';
process.env.DATABASE_URL = TEST_DB;
process.env.UPLOAD_DIR = require('node:path').join(require('node:os').tmpdir(), `ola-uploads-test-${process.pid}`);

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
}

// Plus petite image JPEG valide (1×1 pixel).
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

describe('Fin de service et relevé des compteurs', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const sms = new FakeSms();
  let yao: string;
  let mariam: string;
  let admin: string;
  let awa: string;
  let p1Super: string;
  let p1Gasoil: string;
  let p2Gasoil: string;
  let firstShift: string;

  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const staffLogin = async (code: string, pin: string) =>
    (await http().post('/v1/staff/auth/login').send({ deviceId: DEMO.deviceId, staffCode: code, pin }).expect(200)).body.accessToken as string;
  const pay = (productId: string, amountXof: number) =>
    http().post('/v1/staff/transactions').set(as(yao)).send({ id: randomUUID(), customerId: awa, productId, amountXof, customerPin: '4827', occurredAt: new Date().toISOString() }).expect(201);

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
    await seed(prisma);
    // Camion : pas de plafond gênant pour les pleins du test.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SmsService).useValue(sms).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1', { exclude: ['health'] });
    await app.init();

    yao = await staffLogin(DEMO.staff.yao.code, DEMO.staff.yao.pin);
    mariam = await staffLogin(DEMO.staff.mariam.code, DEMO.staff.mariam.pin);
    admin = (await http().post('/v1/admin/auth/login').send({ phone: '0700000100', password: DEMO.staff.manager.password }).expect(200)).body.accessToken;

    await http().post('/v1/staff/customers/otp').set(as(yao)).send({ phone: '0708451212' }).expect(202);
    const code = sms.sent[sms.sent.length - 1].text.match(/\b(\d{6})\b/)![1];
    awa = (
      await http().post('/v1/staff/customers').set(as(yao)).send({ phone: '0708451212', firstName: 'Awa', vehicleType: 'TRUCK', pin: '4827', otpCode: code, termsAccepted: true }).expect(201)
    ).body.id;

    const boot = await http().get('/v1/staff/bootstrap').set(as(yao)).expect(200);
    const nozzle = (pump: number, code: string) =>
      boot.body.nozzles.find((n: { pumpNumber: number; productId: string }) => n.pumpNumber === pump && n.productId === (code === 'SUPER' ? DEMO.products.super : DEMO.products.gasoil)).id;
    p1Super = nozzle(1, 'SUPER');
    p1Gasoil = nozzle(1, 'GASOIL');
    p2Gasoil = nozzle(2, 'GASOIL');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it('pas de service ouvert au départ ; un passage sans service reste possible', async () => {
    const res = await http().get('/v1/staff/shifts/current').set(as(yao)).expect(200);
    expect(res.body).toEqual({ shift: null });
    await pay(DEMO.products.super, 2_000);
    expect((await prisma.transaction.findFirstOrThrow({ where: { customerId: awa } })).shiftId).toBeNull();
  });

  it('ouvre le service avec les index de début de la pompe 1', async () => {
    const res = await http()
      .post('/v1/staff/shifts')
      .set(as(yao))
      .send({ readings: [{ nozzleId: p1Super, valueLiters: 1000 }, { nozzleId: p1Gasoil, valueLiters: 2000.5 }] })
      .expect(201);
    firstShift = res.body.id;
    expect(res.body).toMatchObject({ status: 'OPEN', attendant: 'Yao K.' });
    expect(res.body.nozzles).toEqual([
      expect.objectContaining({ label: 'P1 Gasoil', start: 2000.5, end: null }),
      expect.objectContaining({ label: 'P1 Super', start: 1000, end: null }),
    ]);
    const current = await http().get('/v1/staff/shifts/current').set(as(yao)).expect(200);
    expect(current.body.shift.id).toBe(firstShift);
  });

  it('refuse un second service ouvert, et un pistolet déjà suivi par un collègue', async () => {
    await http().post('/v1/staff/shifts').set(as(yao)).send({ readings: [{ nozzleId: p2Gasoil, valueLiters: 10 }] }).expect(409);
    const res = await http().post('/v1/staff/shifts').set(as(mariam)).send({ readings: [{ nozzleId: p1Super, valueLiters: 1000 }] }).expect(409);
    expect(res.body.message).toBe('Le pistolet P1 Super est déjà suivi par le service de Yao.');
  });

  it('rattache les passages au service ouvert', async () => {
    await pay(DEMO.products.gasoil, 10_000); // 13,99 L
    await pay(DEMO.products.super, 5_000); // 5,71 L
    const shift = await prisma.shift.findUniqueOrThrow({ where: { id: firstShift }, include: { transactions: true } });
    expect(shift.transactions).toHaveLength(2);
  });

  it('refuse une fermeture incomplète ou avec un index qui recule', async () => {
    const incomplete = await http().post(`/v1/staff/shifts/${firstShift}/close`).set(as(yao)).send({ readings: [{ nozzleId: p1Super, valueLiters: 1050 }] }).expect(422);
    expect(incomplete.body).toMatchObject({ code: 'READINGS_INCOMPLETE', message: expect.stringContaining('P1 Gasoil') });
    const lower = await http()
      .post(`/v1/staff/shifts/${firstShift}/close`)
      .set(as(yao))
      .send({ readings: [{ nozzleId: p1Super, valueLiters: 999 }, { nozzleId: p1Gasoil, valueLiters: 2100 }] })
      .expect(422);
    expect(lower.body.code).toBe('READING_LOWER_THAN_START');
  });

  it('ferme le service : litres pompés, litres fidélité et taux de capture par produit', async () => {
    const res = await http()
      .post(`/v1/staff/shifts/${firstShift}/close`)
      .set(as(yao))
      .send({ readings: [{ nozzleId: p1Super, valueLiters: 1050 }, { nozzleId: p1Gasoil, valueLiters: 2040.5 }] })
      .expect(201);
    expect(res.body.status).toBe('CLOSED');
    expect(res.body.transactionCount).toBe(2);
    const byName = Object.fromEntries(res.body.reconciliation.map((l: { productName: string }) => [l.productName, l]));
    expect(byName.Super).toMatchObject({ pumpedLiters: 50, loyaltyLiters: 5.71, captureRate: 0.1142, overCaptured: false });
    expect(byName.Gasoil).toMatchObject({ pumpedLiters: 40, loyaltyLiters: 13.99, captureRate: 0.3498, overCaptured: false });
    expect(await prisma.fraudAlert.count({ where: { type: 'RECONCILIATION_GAP' } })).toBe(0);
    await http().post(`/v1/staff/shifts/${firstShift}/close`).set(as(yao)).send({ readings: [{ nozzleId: p1Super, valueLiters: 1060 }, { nozzleId: p1Gasoil, valueLiters: 2050 }] }).expect(409);
  });

  it('refuse d’ouvrir avec un index inférieur au dernier relevé de fin', async () => {
    const res = await http().post('/v1/staff/shifts').set(as(yao)).send({ readings: [{ nozzleId: p1Gasoil, valueLiters: 2000 }] }).expect(422);
    expect(res.body.message).toContain('inférieur au dernier relevé (2040,5 L)');
  });

  it('alerte le gérant quand les litres fidélité dépassent les litres pompés', async () => {
    const open = await http().post('/v1/staff/shifts').set(as(yao)).send({ readings: [{ nozzleId: p1Gasoil, valueLiters: 2040.5 }] }).expect(201);
    for (let i = 0; i < 3; i++) await pay(DEMO.products.gasoil, 10_000); // 3 × 13,99 = 41,97 L saisis
    const res = await http().post(`/v1/staff/shifts/${open.body.id}/close`).set(as(yao)).send({ readings: [{ nozzleId: p1Gasoil, valueLiters: 2060.5 }] }).expect(201); // 20 L pompés
    expect(res.body.reconciliation[0]).toMatchObject({ pumpedLiters: 20, loyaltyLiters: 41.97, overCaptured: true });
    const alert = await prisma.fraudAlert.findFirstOrThrow({ where: { type: 'RECONCILIATION_GAP' } });
    expect(alert).toMatchObject({ severity: 'CRITICAL', staffId: DEMO.staff.yao.id, shiftId: open.body.id });

    const alerts = await http().get('/v1/admin/alerts').set(as(admin)).expect(200);
    expect(alerts.body.items.find((a: { type: string }) => a.type === 'RECONCILIATION_GAP')).toMatchObject({ label: 'Écart avec les compteurs des pompes', staff: 'Yao K.' });
  });

  it('le gérant voit les services, le taux de capture, et valide après relecture', async () => {
    const list = await http().get('/v1/admin/shifts').set(as(admin)).expect(200);
    expect(list.body.total).toBe(2);
    await http().post(`/v1/admin/shifts/${firstShift}/review`).set(as(admin)).send({ note: 'Compteurs vérifiés.' }).expect(201);
    await http().post(`/v1/admin/shifts/${firstShift}/review`).set(as(admin)).send({}).expect(409);
    const reviewed = await http().get('/v1/admin/shifts').set(as(admin)).query({ status: 'REVIEWED' }).expect(200);
    expect(reviewed.body.items[0]).toMatchObject({ id: firstShift, managerNote: 'Compteurs vérifiés.' });

    const dash = await http().get('/v1/admin/dashboard').set(as(admin)).expect(200);
    // 50 + 40 + 20 = 110 L pompés ; 5,71 + 13,99 + 41,97 = 61,67 L fidélité
    expect(dash.body.capture).toMatchObject({ shifts: 2, pumpedLiters: 110, loyaltyLiters: 61.67, rate: 0.561, gaps: 1 });
  });

  it('enregistre la photo d’un compteur, visible seulement par le gérant', async () => {
    const up = await http().post('/v1/staff/uploads').set(as(yao)).attach('file', JPEG, { filename: 'compteur.jpg', contentType: 'image/jpeg' }).expect(201);
    expect(up.body.url).toMatch(/^uploads\/[0-9a-f-]{36}\.jpg$/);
    const open = await http().post('/v1/staff/shifts').set(as(yao)).send({ readings: [{ nozzleId: p2Gasoil, valueLiters: 500, photoUrl: up.body.url }] }).expect(201);
    expect(open.body.nozzles[0].startPhoto).toBe(up.body.url);

    const name = up.body.url.split('/')[1];
    const photo = await http().get(`/v1/admin/uploads/${name}`).set(as(admin)).expect(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    await http().get(`/v1/admin/uploads/${name}`).set(as(yao)).expect(401);
    await http().get('/v1/admin/uploads/..%2F..%2Fetc%2Fpasswd').set(as(admin)).expect(404);
    await http().post('/v1/staff/uploads').set(as(yao)).attach('file', Buffer.from('pas une image'), { filename: 'x.txt', contentType: 'text/plain' }).expect(422);
  });
});
