import { PrismaClient } from '@prisma/client';
import { hashPin } from '../common/secrets';

/**
 * Données de démonstration pour le développement et les tests.
 * Les prix, règles de points, plafonds et seuils sont des EXEMPLES
 * (voir docs/04-valeurs-a-confirmer.md) : ils seront remplacés par les valeurs du client.
 *
 * Identifiants fixes pour que l'app pompiste puisse s'y connecter en développement.
 */
export const DEMO = {
  orgId: '00000000-0000-4000-8000-000000000001',
  orgSlug: 'ola-latrie',
  stationId: '00000000-0000-4000-8000-000000000010',
  deviceId: '00000000-0000-4000-8000-000000000020',
  products: {
    super: '00000000-0000-4000-8000-000000000101',
    gasoil: '00000000-0000-4000-8000-000000000102',
    boutique: '00000000-0000-4000-8000-000000000103',
    lavage: '00000000-0000-4000-8000-000000000104',
  },
  staff: {
    manager: { id: '00000000-0000-4000-8000-000000000200', code: '100', pin: '1470', phone: '+2250700000100', password: 'Gerant-Latrie-2026' },
    yao: { id: '00000000-0000-4000-8000-000000000201', code: '104', pin: '2580', phone: '+2250700000104' },
    mariam: { id: '00000000-0000-4000-8000-000000000202', code: '105', pin: '3691', phone: '+2250500000105' },
  },
  priceValidFrom: new Date('2026-01-01T00:00:00Z'),
};

export async function seed(prisma: PrismaClient): Promise<void> {
  const d = DEMO;
  await prisma.organization.upsert({
    where: { id: d.orgId },
    update: {},
    create: { id: d.orgId, name: 'Ola Latrie', slug: d.orgSlug },
  });
  await prisma.loyaltySettings.upsert({
    where: { organizationId: d.orgId },
    update: {},
    create: {
      organizationId: d.orgId,
      vehicleLiterCaps: { MOTO: 15, CAR: 80, TAXI: 80, MINIBUS: 150, TRUCK: 600, OTHER: 100 },
    },
  });
  await prisma.station.upsert({
    where: { id: d.stationId },
    update: {},
    create: { id: d.stationId, organizationId: d.orgId, name: 'Ola Latrie', address: 'Abidjan' },
  });
  await prisma.device.upsert({
    where: { id: d.deviceId },
    update: {},
    create: { id: d.deviceId, stationId: d.stationId, name: 'Téléphone pompes 1-3' },
  });

  const products = [
    { id: d.products.super, code: 'SUPER', name: 'Super', category: 'FUEL', unit: 'LITER', sortOrder: 1 },
    { id: d.products.gasoil, code: 'GASOIL', name: 'Gasoil', category: 'FUEL', unit: 'LITER', sortOrder: 2 },
    { id: d.products.boutique, code: 'BOUTIQUE', name: 'Boutique', category: 'SHOP', unit: 'AMOUNT', sortOrder: 3 },
    { id: d.products.lavage, code: 'LAVAGE', name: 'Lavage', category: 'SERVICE', unit: 'AMOUNT', sortOrder: 4 },
  ] as const;
  for (const p of products) {
    await prisma.product.upsert({ where: { id: p.id }, update: {}, create: { ...p, organizationId: d.orgId } });
  }

  const managerId = d.staff.manager.id;
  const staff = [
    { ...d.staff.manager, role: 'MANAGER', firstName: 'Gérant', lastName: 'Latrie' },
    { ...d.staff.yao, role: 'ATTENDANT', firstName: 'Yao', lastName: 'K.' },
    { ...d.staff.mariam, role: 'ATTENDANT', firstName: 'Mariam', lastName: 'T.' },
  ] as const;
  for (const s of staff) {
    await prisma.staffUser.upsert({
      where: { id: s.id },
      update: {},
      create: {
        id: s.id,
        organizationId: d.orgId,
        stationId: d.stationId,
        role: s.role,
        firstName: s.firstName,
        lastName: s.lastName,
        phone: s.phone,
        staffCode: s.code,
        pinHash: await hashPin(s.pin),
        passwordHash: 'password' in s ? await hashPin(s.password) : null,
      },
    });
  }

  // Prix d'EXEMPLE (à remplacer par les vrais prix de la station).
  if ((await prisma.productPrice.count({ where: { stationId: d.stationId } })) === 0) {
    await prisma.productPrice.createMany({
      data: [
        { stationId: d.stationId, productId: d.products.super, unitPriceXof: 875, validFrom: d.priceValidFrom, setById: managerId },
        { stationId: d.stationId, productId: d.products.gasoil, unitPriceXof: 715, validFrom: d.priceValidFrom, setById: managerId },
      ],
    });
  }

  // Pompes 1 à 3, chacune avec un pistolet Super et un pistolet Gasoil.
  for (const number of [1, 2, 3]) {
    const pump = await prisma.pump.upsert({
      where: { stationId_number: { stationId: d.stationId, number } },
      update: {},
      create: { stationId: d.stationId, number },
    });
    if ((await prisma.nozzle.count({ where: { pumpId: pump.id } })) === 0) {
      await prisma.nozzle.createMany({
        data: [
          { pumpId: pump.id, productId: d.products.super, label: `P${number} Super` },
          { pumpId: pump.id, productId: d.products.gasoil, label: `P${number} Gasoil` },
        ],
      });
    }
  }

  // Règles de points d'EXEMPLE : toujours sur la somme.
  if ((await prisma.loyaltyRule.count({ where: { organizationId: d.orgId } })) === 0) {
    await prisma.loyaltyRule.createMany({
      data: [
        { organizationId: d.orgId, category: 'FUEL', type: 'POINTS_PER_AMOUNT', points: 1, per: 1000, validFrom: d.priceValidFrom },
        { organizationId: d.orgId, category: 'SHOP', type: 'POINTS_PER_AMOUNT', points: 1, per: 500, validFrom: d.priceValidFrom },
        { organizationId: d.orgId, category: 'SERVICE', type: 'POINTS_PER_AMOUNT', points: 1, per: 500, validFrom: d.priceValidFrom },
      ],
    });
  }
  if ((await prisma.tier.count({ where: { organizationId: d.orgId } })) === 0) {
    await prisma.tier.createMany({
      data: [
        { organizationId: d.orgId, name: 'Bronze', rank: 1, minPoints: 0, color: '#A8642A' },
        { organizationId: d.orgId, name: 'Silver', rank: 2, minPoints: 500, color: '#7C868E' },
        { organizationId: d.orgId, name: 'Gold', rank: 3, minPoints: 1500, color: '#C9971A' },
      ],
    });
  }
  // Offres et événements d'EXEMPLE.
  if ((await prisma.announcement.count({ where: { organizationId: d.orgId } })) === 0) {
    const match = new Date();
    match.setUTCDate(match.getUTCDate() + ((6 - match.getUTCDay() + 7) % 7 || 7)); // samedi prochain
    match.setUTCHours(20, 0, 0, 0);
    const end = new Date(match.getTime() + 4 * 3_600_000);
    await prisma.announcement.createMany({
      data: [
        {
          organizationId: d.orgId,
          kind: 'EVENT',
          title: 'Match sur grand écran',
          body: 'Venez suivre le match à la station Ola Latrie. Une boisson offerte aux membres OLA CLUB.',
          startsAt: match,
          endsAt: end,
          location: 'Station Ola Latrie, espace boutique',
          conditions: 'Présentez votre numéro ou votre QR code à l’accueil. Une boisson par membre.',
          hasClaimableGift: true,
          status: 'PUBLISHED',
          createdById: managerId,
        },
        {
          organizationId: d.orgId,
          kind: 'OFFER',
          title: 'Lavage à -20 % le mardi',
          body: 'Tous les mardis, le lavage est à -20 % pour les membres OLA CLUB.',
          conditions: 'Sur présentation du QR code. Non cumulable.',
          status: 'PUBLISHED',
          createdById: managerId,
        },
        {
          organizationId: d.orgId,
          kind: 'EVENT',
          title: 'Soirée des membres Gold',
          body: 'Une soirée réservée à nos meilleurs clients, avec cadeaux.',
          startsAt: match,
          endsAt: end,
          targetTierRanks: [3],
          hasClaimableGift: true,
          status: 'PUBLISHED',
          createdById: managerId,
        },
      ],
    });
  }
  if ((await prisma.reward.count({ where: { organizationId: d.orgId } })) === 0) {
    await prisma.reward.createMany({
      data: [
        { organizationId: d.orgId, name: 'Boisson offerte', pointsCost: 50 },
        { organizationId: d.orgId, name: 'Lavage offert', pointsCost: 200 },
        { organizationId: d.orgId, name: 'Bon carburant 5 000 F', pointsCost: 600 },
      ],
    });
  }
}
