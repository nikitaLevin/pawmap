import { type DataSourceOptions } from 'typeorm';

import { type Env } from '../../config/env.js';
import { MIGRATIONS } from './migrations/index.js';
import { SnakeNamingStrategy } from './snake-naming-strategy.js';

/**
 * pg waits forever for a connection by default. If Postgres stops answering (rather than
 * refusing), every readiness poll would leave one more attempt hanging until the pool is
 * exhausted and all queries stall. Bounded, the attempts fail and free their slot.
 */
export const DATABASE_CONNECT_TIMEOUT_MS = 5_000;

/** TypeORM options shared by the Nest app, the CLI (`data-source.ts`) and the integration tests. */
export function buildDataSourceOptions(env: Pick<Env, 'DATABASE_URL'>): DataSourceOptions {
  return {
    type: 'postgres',
    url: env.DATABASE_URL,
    connectTimeoutMS: DATABASE_CONNECT_TIMEOUT_MS,
    namingStrategy: new SnakeNamingStrategy(),
    // Entities are registered here as they arrive (step 4 onward).
    entities: [],
    migrations: MIGRATIONS,
    migrationsTransactionMode: 'each',
    // The schema changes only through reviewed migrations (PLAN §3.5).
    synchronize: false,
    logging: false,
  };
}
