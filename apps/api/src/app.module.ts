import { Module } from '@nestjs/common';

import { LoggingModule } from './common/logging/logging.module.js';
import { EnvModule } from './config/env.module.js';
import { DatabaseModule } from './infra/db/database.module.js';
import { RedisModule } from './infra/redis/redis.module.js';
import { HealthModule } from './modules/health/health.module.js';

@Module({
  imports: [EnvModule, LoggingModule, DatabaseModule, RedisModule, HealthModule],
})
export class AppModule {}
