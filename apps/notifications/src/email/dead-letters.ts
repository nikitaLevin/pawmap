import { Inject, Injectable } from '@nestjs/common';
import {
  type DeadLetterEntry,
  deadLetterEntrySchema,
  NOTIFICATIONS_DEAD_LETTER_QUEUE,
} from '@pawmap/shared-types';
import { type Redis } from 'ioredis';

import { WORKER_ENV, type WorkerEnv } from '../config/env.js';
import { REDIS_CLIENT } from '../infra/redis-client.js';

/** Redis runs with `noeviction`, so the list is capped: the newest entries are kept. */
export const DEAD_LETTERS_MAX = 1_000;

/** Injection token for {@link DeadLetters}. */
export const DEAD_LETTERS = Symbol('DEAD_LETTERS');

/**
 * Where jobs go that used up their attempts or failed for good (PLAN §3.3). An entry is
 * metadata only: the original job, with its address and raw-token link, is removed
 * (`removeOnFail`).
 */
export interface DeadLetters {
  record(entry: DeadLetterEntry): Promise<void>;
}

/**
 * A capped Redis list, newest first: `LRANGE <prefix>:notifications-dead 0 -1` lists it. A list
 * rather than a BullMQ queue, because nothing consumes it and entries must not pile up while
 * production mail is disabled.
 */
@Injectable()
export class RedisDeadLetters implements DeadLetters {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(WORKER_ENV) private readonly env: Pick<WorkerEnv, 'QUEUE_PREFIX'>,
  ) {}

  async record(entry: DeadLetterEntry): Promise<void> {
    const parsed = deadLetterEntrySchema.parse(entry);
    const key = `${this.env.QUEUE_PREFIX}:${NOTIFICATIONS_DEAD_LETTER_QUEUE}`;
    await this.redis
      .multi()
      .lpush(key, JSON.stringify(parsed))
      .ltrim(key, 0, DEAD_LETTERS_MAX - 1)
      .exec();
  }
}
