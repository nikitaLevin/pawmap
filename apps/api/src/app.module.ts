import { Module } from '@nestjs/common';

import { AppGraphqlModule } from './common/graphql/graphql.module.js';
import { LoggingModule } from './common/logging/logging.module.js';
import { ThrottlingModule } from './common/throttling/throttling.module.js';
import { EnvModule } from './config/env.module.js';
import { DatabaseModule } from './infra/db/database.module.js';
import { QueueConnectionModule } from './infra/queue/queue-connection.module.js';
import { QueueModule } from './infra/queue/queue.module.js';
import { RedisModule } from './infra/redis/redis.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DogsModule } from './modules/dogs/dogs.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    EnvModule,
    LoggingModule,
    DatabaseModule,
    RedisModule,
    QueueConnectionModule,
    QueueModule,
    ThrottlingModule,
    AppGraphqlModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DogsModule,
  ],
})
export class AppModule {}
