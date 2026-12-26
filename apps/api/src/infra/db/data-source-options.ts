import { type DataSourceOptions } from 'typeorm';

import { type Env } from '../../config/env.js';
import { EmailTokenEntity } from '../../modules/auth/email/email-token.entity.js';
import { RefreshTokenEntity } from '../../modules/auth/refresh-token.entity.js';
import { DogEntity } from '../../modules/dogs/dog.entity.js';
import { UserEntity } from '../../modules/users/user.entity.js';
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
    // Listed explicitly, like the migrations, so the same list works from src/ and dist/.
    entities: [UserEntity, RefreshTokenEntity, DogEntity, EmailTokenEntity],
    migrations: MIGRATIONS,
    migrationsTransactionMode: 'each',
    // TypeORM would otherwise CREATE EXTENSION citext on connect because an entity uses it.
    // Extensions belong to the migrations (0000), like every other schema change.
    installExtensions: false,
    // The schema changes only through reviewed migrations (PLAN §3.5).
    synchronize: false,
    logging: false,
  };
}
