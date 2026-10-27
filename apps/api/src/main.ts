import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

// Replaced by the zod-validated env config in step 2.
const DEFAULT_PORT = 3001;

async function bootstrap(): Promise<void> {
  const app = configureApp(await NestFactory.create(AppModule));
  await app.listen(Number(process.env.PORT ?? DEFAULT_PORT));
}

await bootstrap();
