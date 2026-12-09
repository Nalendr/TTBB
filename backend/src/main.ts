import type { NextFunction, Request, Response } from 'express';
import { NestFactory } from '@nestjs/core';
import { loadDotEnv } from './config/env.loader';
loadDotEnv();
import { AppModule } from './app.module';
import { NotFoundExceptionFilter } from './common/filters/not-found-exception.filter';
import { appConfig } from './config/app.config';

async function bootstrap() {
  const cfg = appConfig();
  const app = await NestFactory.create(AppModule);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new NotFoundExceptionFilter());

  const rawOrigins = cfg.frontendUrl
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const allowedOrigins = new Set(rawOrigins);
  for (const origin of rawOrigins) {
    if (origin.includes('://localhost')) {
      allowedOrigins.add(origin.replace('://localhost', '://127.0.0.1'));
    } else if (origin.includes('://127.0.0.1')) {
      allowedOrigins.add(origin.replace('://127.0.0.1', '://localhost'));
    }
  }

  app.enableCors({
    origin: Array.from(allowedOrigins),
    credentials: true,
  });
  await app.listen(cfg.port);
}
bootstrap();
