import { randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { RateLimitedError } from '../../src/common/errors/domain-error.js';
import {
  LOGIN_FAILURES_PER_ACCOUNT,
  LOGIN_FAILURES_PER_CLIENT,
  RedisLoginAttemptLimiter,
} from '../../src/modules/auth/login-attempt-limiter.js';
import { started } from '../support/started.js';

describe('RedisLoginAttemptLimiter against real Redis', () => {
  let redis: Redis | undefined;
  let limiter: RedisLoginAttemptLimiter;

  beforeAll(() => {
    redis = new Redis(inject('redisUrl'));
    limiter = new RedisLoginAttemptLimiter(redis);
  });

  afterAll(async () => {
    await redis?.quit();
  });

  const email = (): string => `owner-${randomUUID()}@example.com`;

  async function fail(account: string, ip: string, times: number): Promise<void> {
    for (let i = 0; i < times; i += 1) {
      await limiter.recordFailure(account, ip);
    }
  }

  it('allows a client until it reaches the failure limit for the account', async () => {
    const account = email();
    await fail(account, '10.0.0.1', LOGIN_FAILURES_PER_CLIENT - 1);

    await expect(limiter.assertAllowed(account, '10.0.0.1')).resolves.toBeUndefined();
    await limiter.recordFailure(account, '10.0.0.1');
    await expect(limiter.assertAllowed(account, '10.0.0.1')).rejects.toThrow(RateLimitedError);
  });

  it('does not block the account’s owner on another address (no targeted lockout)', async () => {
    const account = email();
    await fail(account, '10.0.0.2', LOGIN_FAILURES_PER_CLIENT);

    await expect(limiter.assertAllowed(account, '10.0.0.3')).resolves.toBeUndefined();
  });

  it('caps failures per account across all addresses (distributed guessing)', async () => {
    const account = email();
    for (let i = 0; i < LOGIN_FAILURES_PER_ACCOUNT; i += 1) {
      await limiter.recordFailure(
        account,
        `10.1.${String(Math.floor(i / 250))}.${String(i % 250)}`,
      );
    }

    await expect(limiter.assertAllowed(account, '10.9.9.9')).rejects.toThrow(RateLimitedError);
  });

  it('clears the client’s count on success, so a forgetful owner is not punished later', async () => {
    const account = email();
    await fail(account, '10.0.0.4', LOGIN_FAILURES_PER_CLIENT - 1);

    await limiter.recordSuccess(account, '10.0.0.4');
    await fail(account, '10.0.0.4', LOGIN_FAILURES_PER_CLIENT - 1);

    await expect(limiter.assertAllowed(account, '10.0.0.4')).resolves.toBeUndefined();
  });

  it('keys counters by a hash, never the email address, and always with a TTL', async () => {
    const account = email();
    await limiter.recordFailure(account, '10.0.0.5');

    const client = started(redis, 'redis');
    const keys = await client.keys('login-failures:*');
    const ttls = await Promise.all(keys.map((key) => client.pttl(key)));

    expect(keys.some((key) => key.includes(account))).toBe(false);
    expect(ttls.every((ttl) => ttl > 0)).toBe(true);
  });
});
