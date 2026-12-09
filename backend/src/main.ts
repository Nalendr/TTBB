import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');

  const rawOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:3000')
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
  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
