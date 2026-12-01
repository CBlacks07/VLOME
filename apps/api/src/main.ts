import 'dotenv/config'; // charge .env (API_PORT, JWT_SECRET…)
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { UPLOADS_DIR } from './uploads/uploads.controller';
import { noStore } from './common/no-store.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // maxAge : le navigateur mémorise l'autorisation au lieu de la redemander avant chaque appel (2 h au plus).
  app.enableCors({ origin: true, credentials: true, maxAge: 7200 });
  app.use(noStore);
  app.setGlobalPrefix('api');
  // Images envoyées (produits, tournois) — hors préfixe /api.
  app.useStaticAssets(UPLOADS_DIR, { prefix: '/uploads/' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
  const port = process.env.API_PORT ?? 4000;
  await app.listen(port);
  console.log(`Miabe Esport API prête sur http://localhost:${port}/api`);
}
bootstrap();
