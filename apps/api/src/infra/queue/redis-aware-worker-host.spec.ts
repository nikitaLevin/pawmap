import { type Worker } from 'bullmq';
import { type Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { RedisAwareWorkerHost } from './redis-aware-worker-host.js';

class TestHost extends RedisAwareWorkerHost {
  constructor(
    redis: Redis,
    private readonly fakeWorker: Worker,
  ) {
    super(redis);
  }

  override get worker(): Worker {
    return this.fakeWorker;
  }

  process(): Promise<void> {
    return Promise.resolve();
  }
}

function setup(status: string) {
  const close = vi.fn(() => Promise.resolve());
  const host = new TestHost({ status } as Redis, { close } as unknown as Worker);
  return { close, host };
}

describe('RedisAwareWorkerHost', () => {
  it('force-closes the worker when Redis is unreachable, so shutdown cannot hang', async () => {
    const { close, host } = setup('reconnecting');

    await host.onModuleDestroy();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('leaves a healthy worker to the normal close, which lets the job in flight finish', async () => {
    const { close, host } = setup('ready');

    await host.onModuleDestroy();

    expect(close).not.toHaveBeenCalled();
  });
});
