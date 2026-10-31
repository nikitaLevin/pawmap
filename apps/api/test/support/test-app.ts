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
  /** Overrides the proxies trusted for `X-Forwarded-For`; `loopback` stands in for Fly's network. */
  readonly trustedProxies?: readonly string[];
}

/** A validated test env: real connection URLs, a throwaway signing key, silent logs. */
export function testEnv({ databaseUrl, redisUrl }: TestAppOptions): Env {
  return parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    JWT_PRIVATE_KEY: testJwtPrivateKey(),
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
  })
    .overrideProvider(ENV)
    .useValue(testEnv(options))
    .compile();
  const app = configureApp(moduleRef.createNestApplication<HttpApp>({ logger: false }), {
    apiDocs: true,
    ...(options.trustedProxies === undefined ? {} : { trustedProxies: options.trustedProxies }),
  });
  await app.init();
  await app.get(DataSource).runMigrations();
  return app;
}
