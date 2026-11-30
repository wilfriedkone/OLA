import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  // Version web des apps : origines autorisées (séparées par des virgules). Par défaut en dev : toutes.
  const origins = process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()).filter(Boolean);
  app.enableCors({ origin: origins?.length ? origins : !process.env.NODE_ENV || process.env.NODE_ENV !== 'production' });
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`OLA STATION API démarrée sur le port ${port}`);
}

void bootstrap();
