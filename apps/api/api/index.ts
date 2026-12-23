// Point d'entrée serverless (Vercel) : NestJS ne peut pas appeler app.listen()
// dans une fonction serverless — on expose plutôt l'instance Express sous-jacente
// comme handler (req, res), réutilisée d'un appel à l'autre pendant que la
// fonction reste "chaude" pour éviter de rebooter Nest à chaque requête.
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { AppModule } from '../src/app.module';
import { noStore } from '../src/common/no-store.middleware';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedHandler: any;

async function getHandler() {
  if (!cachedHandler) {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
    // Derrière le proxy Vercel : sans ça, req.ip renvoie l'IP du proxy pour tout le monde (throttling par IP inopérant).
    app.set('trust proxy', 1);
    // maxAge : le navigateur mémorise l'autorisation au lieu de la redemander avant chaque appel (2 h au plus).
    app.enableCors({ origin: true, credentials: true, maxAge: 7200 });
    app.use(noStore);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
    await app.init();
    cachedHandler = app.getHttpAdapter().getInstance();
  }
  return cachedHandler;
}

export default async function handler(req: Request, res: Response) {
  const server = await getHandler();
  server(req, res);
}
