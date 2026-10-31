import { Module } from '@nestjs/common';

import { LoggingModule } from './common/logging/logging.module.js';
import { ThrottlingModule } from './common/throttling/throttling.module.js';
import { EnvModule } from './config/env.module.js';
import { DatabaseModule } from './infra/db/database.module.js';
import { RedisModule } from './infra/redis/redis.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { HealthModule } from './modules/health/health.module.js';

@Module({
  imports: [
    EnvModule,
    LoggingModule,
    DatabaseModule,
    RedisModule,
    ThrottlingModule,
    HealthModule,
    AuthModule,
  ],
})
export class AppModule {}
