import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { type Env } from './config/env.js';
import { ENV } from './config/env.module.js';
import { loadEnvFile } from './config/load-env-file.js';

loadEnvFile();

async function bootstrap(): Promise<void> {
  // Env is validated while the module graph is built, so a bad .env stops the boot here.
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: true }));
  app.useLogger(app.get(Logger));
  await app.listen(app.get<Env>(ENV).PORT);
}

await bootstrap();
