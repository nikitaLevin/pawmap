import { randomUUID } from 'node:crypto';

import { type INestApplication, type Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type request from 'supertest';
import { DataSource } from 'typeorm';

import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { type Env, parseEnv } from '../../src/config/env.js';
import { ENV } from '../../src/config/env.module.js';
import { testJwtPrivateKey } from './jwt-keys.js';

export type HttpApp = INestApplication<Parameters<typeof request>[0]>;

export interface TestAppOptions {
  readonly databaseUrl: string;
  readonly redisUrl: string;
  /** Test-only controllers mounted next to the app's, e.g. a route behind `JwtAuthGuard`. */
  readonly controllers?: readonly Type[];
  /** Test-only providers, e.g. a resolver that adds types the real schema does not have. */
  readonly providers?: readonly Type[];
  /** Simulates running on Fly, which sets `FLY_APP_NAME` on every machine. */
  readonly flyAppName?: string;
  /**
   * BullMQ key prefix. Test files share one Redis, so each app gets its own prefix unless a
   * test needs a known one; otherwise one file's API would process another file's jobs.
   */
  readonly queuePrefix?: string;
}

/** The origin emailed links point at in tests. */
export const TEST_WEB_ORIGIN = 'https://pawmap.test';

/** A validated test env: real connection URLs, a throwaway signing key, silent logs. */
export function testEnv({ databaseUrl, redisUrl, flyAppName, queuePrefix }: TestAppOptions): Env {
  return parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    JWT_PRIVATE_KEY: testJwtPrivateKey(),
    FLY_APP_NAME: flyAppName,
    WEB_ORIGIN: TEST_WEB_ORIGIN,
    QUEUE_PREFIX: queuePrefix ?? `test-${randomUUID()}`,
  });
}

/**
 * Boots the full AppModule (same HTTP setup as `main.ts`, Swagger included) against real
 * Postgres and Redis, then applies every migration so tests start from the production schema.
 */
export async function createTestApp(options: TestAppOptions): Promise<HttpApp> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [...(options.controllers ?? [])],
    providers: [...(options.providers ?? [])],
  })
    .overrideProvider(ENV)
    .useValue(testEnv(options))
    .compile();
  const app = configureApp(moduleRef.createNestApplication<HttpApp>({ logger: false }), {
    apiDocs: true,
  });
  await app.init();
  await app.get(DataSource).runMigrations();
  return app;
}
