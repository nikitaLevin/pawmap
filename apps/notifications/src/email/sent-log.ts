import { Inject, Injectable } from '@nestjs/common';
import { type Redis } from 'ioredis';

import { WORKER_ENV, type WorkerEnv } from '../config/env.js';
import { REDIS_CLIENT } from '../infra/redis-client.js';

/** Longer than a job can live: five attempts take about five minutes. */
const SENT_MARKER_TTL_S = 7 * 24 * 60 * 60;

/** Injection token for {@link SentLog}. */
export const SENT_LOG = Symbol('SENT_LOG');

/**
 * Which jobs already sent their email. A worker that sent but died before acknowledging the job
 * sees the marker on the retry and does not send again (BullMQ delivers at least once).
 */
export interface SentLog {
  wasSent(jobId: string): Promise<boolean>;
  markSent(jobId: string): Promise<void>;
}

@Injectable()
export class RedisSentLog implements SentLog {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(WORKER_ENV) private readonly env: Pick<WorkerEnv, 'QUEUE_PREFIX'>,
  ) {}

  async wasSent(jobId: string): Promise<boolean> {
    return (await this.redis.exists(this.key(jobId))) === 1;
  }

  async markSent(jobId: string): Promise<void> {
    await this.redis.set(this.key(jobId), '1', 'EX', SENT_MARKER_TTL_S);
  }

  private key(jobId: string): string {
    return `${this.env.QUEUE_PREFIX}:notifications:sent:${jobId}`;
  }
}
