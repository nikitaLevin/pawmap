import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type request from 'supertest';
import { DataSource } from 'typeorm';

import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { type Env, parseEnv } from '../../src/config/env.js';
import { ENV } from '../../src/config/env.module.js';

export type HttpApp = INestApplication<Parameters<typeof request>[0]>;

export interface TestAppOptions {
  readonly databaseUrl: string;
  readonly redisUrl: string;
}

/** A validated test env: real connection URLs, silent logs. */
export function testEnv({ databaseUrl, redisUrl }: TestAppOptions): Env {
  return parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
  });
}

/**
 * Boots the full AppModule (same HTTP setup as `main.ts`) against real Postgres and Redis,
 * then applies every migration so tests start from the production schema.
 */
export async function createTestApp(options: TestAppOptions): Promise<HttpApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(testEnv(options))
    .compile();
  const app = configureApp(moduleRef.createNestApplication<HttpApp>({ logger: false }));
  await app.init();
  await app.get(DataSource).runMigrations();
  return app;
}
