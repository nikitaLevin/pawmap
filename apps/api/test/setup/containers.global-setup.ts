import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import { type TestProject } from 'vitest/node';

import { POSTGRES_IMAGE, POSTGRES_PLATFORM, REDIS_IMAGE } from '../support/images.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Superuser URL of the shared Postgres container; tests create their own database on it. */
    readonly postgresAdminUrl: string;
    readonly redisUrl: string;
  }
}

/** Starts one PostGIS and one Redis container for the whole integration run. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer(POSTGRES_IMAGE).withPlatform(POSTGRES_PLATFORM).start(),
    new RedisContainer(REDIS_IMAGE).start(),
  ]);

  project.provide('postgresAdminUrl', postgres.getConnectionUri());
  project.provide('redisUrl', redis.getConnectionUrl());

  return async () => {
    await Promise.all([postgres.stop(), redis.stop()]);
  };
}
