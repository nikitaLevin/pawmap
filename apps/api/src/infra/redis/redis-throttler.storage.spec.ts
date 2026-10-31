import { type Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { RedisThrottlerStorage } from './redis-throttler.storage.js';

function redisReplying(reply: readonly number[]): { eval: ReturnType<typeof vi.fn> } {
  return { eval: vi.fn(() => Promise.resolve(reply)) };
}

describe('RedisThrottlerStorage (reply mapping)', () => {
  it('scopes both keys by throttler name and tracker key', async () => {
    const redis = redisReplying([1, 60_000, 0, 0]);

    await new RedisThrottlerStorage(redis as unknown as Redis).increment(
      'k1',
      60_000,
      5,
      30_000,
      'email',
    );

    expect(redis.eval).toHaveBeenCalledWith(
      expect.any(String),
      2,
      'throttle:email:k1:hits',
      'throttle:email:k1:block',
      60_000,
      5,
      30_000,
    );
  });

  it('reports the remaining times in whole seconds, rounded up', async () => {
    const redis = redisReplying([7, 1_200, 1, 299_001]);

    const record = await new RedisThrottlerStorage(redis as unknown as Redis).increment(
      'k1',
      60_000,
      5,
      300_000,
      'default',
    );

    expect(record).toEqual({
      totalHits: 7,
      timeToExpire: 2,
      isBlocked: true,
      timeToBlockExpire: 300,
    });
  });
});
