import { Inject, Injectable } from '@nestjs/common';
import { type Redis } from 'ioredis';

import { REDIS_CLIENT } from './redis-client.js';

/** Readiness probe for Redis. */
@Injectable()
export class RedisProbe {
  readonly name = 'redis';

  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  /** ioredis resolves PING with `PONG` or rejects, so resolving is the whole check. */
  async ping(): Promise<void> {
    await this.client.ping();
  }
}
