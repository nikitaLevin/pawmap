import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { type Redis } from 'ioredis';

import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import {
  closeRedisClient,
  connectRedisClient,
  createRedisClient,
  REDIS_CLIENT,
} from './redis-client.js';
import { RedisProbe } from './redis.probe.js';

/** One shared ioredis connection for the app (BullMQ opens its own in step 9). */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ENV],
      useFactory: (env: Env): Promise<Redis> =>
        connectRedisClient(createRedisClient(env.REDIS_URL, new Logger('Redis'))),
    },
    RedisProbe,
  ],
  exports: [REDIS_CLIENT, RedisProbe],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    await closeRedisClient(this.client);
  }
}
