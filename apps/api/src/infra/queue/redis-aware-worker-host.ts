import { WorkerHost } from '@nestjs/bullmq';
import { type OnModuleDestroy } from '@nestjs/common';
import { type Redis } from 'ioredis';

/**
 * A processor base that cannot hang shutdown. `@nestjs/bullmq` closes workers gracefully,
 * which waits on the worker's blocking connection; with Redis gone that wait never ends. When
 * the app's Redis client is not ready at shutdown, no job can be in flight anyway, so the
 * worker is force-closed first (the later graceful close then returns at once).
 */
export abstract class RedisAwareWorkerHost extends WorkerHost implements OnModuleDestroy {
  protected constructor(private readonly redis: Redis) {
    super();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis.status !== 'ready') {
      await this.worker.close(true);
    }
  }
}
