import { PrismaClient } from '@prisma/client';
import { seed } from './seed';

const prisma = new PrismaClient();
seed(prisma)
  .then(() => console.log('Données de démonstration Ola Latrie créées.'))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
