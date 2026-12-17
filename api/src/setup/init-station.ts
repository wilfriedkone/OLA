/**
 * Création de la VRAIE enseigne et de sa station sur le serveur de production.
 * Aucune donnée de démonstration : ni clients, ni prix, ni cadeaux (le gérant les saisit dans le back-office).
 *
 * Usage (variables d'environnement) :
 *   ORG_NAME="Ola Latrie" ORG_SLUG=ola-latrie STATION_NAME="Ola Latrie" PUMPS=3 \
 *   MANAGER_FIRST_NAME=Prénom MANAGER_LAST_NAME=Nom MANAGER_PHONE=0700000000 \
 *   node dist/setup/init-station.js
 * MANAGER_PASSWORD est facultatif : sinon un mot de passe est généré et affiché une seule fois.
 */
import { PrismaClient } from '@prisma/client';
import { randomBytes, randomInt } from 'node:crypto';
import { hashPin } from '../common/secrets';
import { normalizeCiPhone } from '../domain/phone';
import { pinProblem } from '../domain/pin';

function env(name: string, fallback?: string): string {
  const v = process.env[name]?.trim() || fallback;
  if (!v) throw new Error(`Variable ${name} manquante.`);
  return v;
}

function strongPin(phone: string): string {
  for (;;) {
    const pin = String(randomInt(0, 10_000)).padStart(4, '0');
    if (!pinProblem(pin, phone)) return pin;
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const orgName = env('ORG_NAME');
    const slug = env('ORG_SLUG');
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) throw new Error('ORG_SLUG : lettres minuscules, chiffres et tirets (ex. ola-latrie).');
    const stationName = env('STATION_NAME', orgName);
    const pumps = Number(env('PUMPS', '3'));
    if (!Number.isInteger(pumps) || pumps < 1 || pumps > 30) throw new Error('PUMPS : nombre de pompes entre 1 et 30.');
    const phone = normalizeCiPhone(env('MANAGER_PHONE'));
    const generated = !process.env.MANAGER_PASSWORD;
    const password = process.env.MANAGER_PASSWORD || randomBytes(9).toString('base64url');
    if (password.length < 10) throw new Error('MANAGER_PASSWORD : 10 caractères minimum.');

    if (await prisma.organization.findUnique({ where: { slug } })) {
      throw new Error(`L'enseigne « ${slug} » existe déjà. Rien n'a été modifié.`);
    }

    const pin = strongPin(phone);
    const result = await prisma.$transaction(async (db) => {
      const org = await db.organization.create({ data: { name: orgName, slug } });
      await db.loyaltySettings.create({ data: { organizationId: org.id, vehicleLiterCaps: { MOTO: 15, CAR: 80, TAXI: 80, MINIBUS: 150, TRUCK: 600, OTHER: 100 } } });
      const station = await db.station.create({ data: { organizationId: org.id, name: stationName, city: env('STATION_CITY', 'Abidjan') } });

      const products = {
        super: await db.product.create({ data: { organizationId: org.id, code: 'SUPER', name: 'Super', category: 'FUEL', unit: 'LITER', sortOrder: 1 } }),
        gasoil: await db.product.create({ data: { organizationId: org.id, code: 'GASOIL', name: 'Gasoil', category: 'FUEL', unit: 'LITER', sortOrder: 2 } }),
      };
      await db.product.create({ data: { organizationId: org.id, code: 'BOUTIQUE', name: 'Boutique', category: 'SHOP', unit: 'AMOUNT', sortOrder: 3 } });
      await db.product.create({ data: { organizationId: org.id, code: 'LAVAGE', name: 'Lavage', category: 'SERVICE', unit: 'AMOUNT', sortOrder: 4 } });
      for (let n = 1; n <= pumps; n++) {
        const pump = await db.pump.create({ data: { stationId: station.id, number: n } });
        await db.nozzle.createMany({
          data: [
            { pumpId: pump.id, productId: products.super.id, label: `P${n} Super` },
            { pumpId: pump.id, productId: products.gasoil.id, label: `P${n} Gasoil` },
          ],
        });
      }

      // Règles et niveaux PROVISOIRES : le gérant les remplace dans « Règles de fidélité ».
      const now = new Date();
      await db.loyaltyRule.createMany({
        data: [
          { organizationId: org.id, category: 'FUEL', type: 'POINTS_PER_AMOUNT', points: 1, per: 1000, validFrom: now },
          { organizationId: org.id, category: 'SHOP', type: 'POINTS_PER_AMOUNT', points: 1, per: 500, validFrom: now },
          { organizationId: org.id, category: 'SERVICE', type: 'POINTS_PER_AMOUNT', points: 1, per: 500, validFrom: now },
        ],
      });
      await db.tier.createMany({
        data: [
          { organizationId: org.id, name: 'Bronze', rank: 1, minPoints: 0 },
          { organizationId: org.id, name: 'Silver', rank: 2, minPoints: 500 },
          { organizationId: org.id, name: 'Gold', rank: 3, minPoints: 1500 },
        ],
      });

      const manager = await db.staffUser.create({
        data: {
          organizationId: org.id,
          stationId: station.id,
          role: 'MANAGER',
          firstName: env('MANAGER_FIRST_NAME'),
          lastName: env('MANAGER_LAST_NAME'),
          phone,
          staffCode: '100',
          pinHash: await hashPin(pin),
          passwordHash: await hashPin(password),
        },
      });
      const device = await db.device.create({ data: { stationId: station.id, name: 'Téléphone de la station 1' } });
      await db.auditLog.create({ data: { organizationId: org.id, actorType: 'SYSTEM', action: 'setup.init', entityType: 'Organization', entityId: org.id, after: { slug, stationName, pumps } } });
      return { org, station, manager, device };
    });

    console.log(`
Enseigne créée : ${result.org.name} (identifiant de l'app client : ${slug})
Station : ${result.station.name}, ${pumps} pompe(s) avec un pistolet Super et un pistolet Gasoil chacune

Compte du gérant (back-office)
  Téléphone     : ${phone}
  Mot de passe  : ${generated ? `${password}   ← NOTEZ-LE MAINTENANT, il ne sera plus affiché` : '(celui que vous avez choisi)'}
  Code et PIN pompiste du gérant : 100 / ${pin}

Premier téléphone de la station (à saisir au premier lancement de l'app pompiste) :
  ${result.device.id}

À faire dans le back-office : saisir les prix du jour, créer les pompistes, régler les points
et les niveaux (valeurs provisoires : 1 pt / 1 000 F carburant, 1 pt / 500 F boutique), créer les cadeaux.
`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`Échec : ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
