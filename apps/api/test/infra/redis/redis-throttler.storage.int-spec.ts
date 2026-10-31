import { randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { RedisThrottlerStorage } from '../../../src/infra/redis/redis-throttler.storage.js';
import { started } from '../../support/started.js';

const MINUTE_MS = 60_000;

describe('RedisThrottlerStorage against real Redis', () => {
  let redis: Redis | undefined;
  let storage: RedisThrottlerStorage;

  beforeAll(() => {
    redis = new Redis(inject('redisUrl'));
    storage = new RedisThrottlerStorage(redis);
  });

  afterAll(async () => {
    await redis?.quit();
  });

  function key(): string {
    return `test-${randomUUID()}`;
  }

  it('counts hits in the window and reports the time left in seconds', async () => {
    const k = key();

    await storage.increment(k, MINUTE_MS, 5, MINUTE_MS, 'default');
    const record = await storage.increment(k, MINUTE_MS, 5, MINUTE_MS, 'default');

    expect(record).toMatchObject({ totalHits: 2, isBlocked: false, timeToBlockExpire: 0 });
    expect(record.timeToExpire).toBeGreaterThan(55);
    expect(record.timeToExpire).toBeLessThanOrEqual(60);
  });

  it('blocks once the limit is exceeded, for the block duration', async () => {
    const k = key();
    for (let i = 0; i < 2; i += 1) {
      await storage.increment(k, MINUTE_MS, 2, 5 * MINUTE_MS, 'default');
    }

    const over = await storage.increment(k, MINUTE_MS, 2, 5 * MINUTE_MS, 'default');
    const stillBlocked = await storage.increment(k, MINUTE_MS, 2, 5 * MINUTE_MS, 'default');

    expect(over).toMatchObject({ totalHits: 3, isBlocked: true });
    expect(over.timeToBlockExpire).toBeGreaterThan(295);
    expect(stillBlocked.isBlocked).toBe(true);
  });

  it('keeps separate counters per key and per throttler name', async () => {
    const k = key();
    await storage.increment(k, MINUTE_MS, 5, MINUTE_MS, 'default');

    const otherName = await storage.increment(k, MINUTE_MS, 5, MINUTE_MS, 'email');
    const otherKey = await storage.increment(key(), MINUTE_MS, 5, MINUTE_MS, 'default');

    expect(otherName.totalHits).toBe(1);
    expect(otherKey.totalHits).toBe(1);
  });

  it('starts a new window once the old one has expired', async () => {
    const k = key();
    const shortTtlMs = 100;
    await storage.increment(k, shortTtlMs, 5, shortTtlMs, 'default');

    await new Promise((resolve) => setTimeout(resolve, shortTtlMs * 2));
    const record = await storage.increment(k, shortTtlMs, 5, shortTtlMs, 'default');

    expect(record.totalHits).toBe(1);
  });

  it('sets an expiry on every key it writes, so nothing lingers in Redis', async () => {
    const k = key();
    await storage.increment(k, MINUTE_MS, 1, MINUTE_MS, 'default');
    await storage.increment(k, MINUTE_MS, 1, MINUTE_MS, 'default');

    const client = started(redis, 'redis');
    const keys = await client.keys(`*${k}*`);
    const ttls = await Promise.all(keys.map((name) => client.pttl(name)));

    expect(keys).toHaveLength(2);
    expect(ttls.every((ttl) => ttl > 0)).toBe(true);
  });
});
