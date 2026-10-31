import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { type Redis } from 'ioredis';

import { RateLimitedError } from '../../common/errors/domain-error.js';
import { REDIS_CLIENT } from '../../infra/redis/redis-client.js';

/** Injection token for {@link LoginAttemptLimiter}. */
export const LOGIN_ATTEMPT_LIMITER = Symbol('LOGIN_ATTEMPT_LIMITER');

const MINUTE_MS = 60_000;

/** Wrong passwords one address may try against one account, per window. */
export const LOGIN_FAILURES_PER_CLIENT = 5;
const CLIENT_WINDOW_MS = 15 * MINUTE_MS;
/** All addresses together, per account: the ceiling for distributed guessing. */
export const LOGIN_FAILURES_PER_ACCOUNT = 50;
const ACCOUNT_WINDOW_MS = 60 * MINUTE_MS;

const KEY_PREFIX = 'login-failures';

/**
 * Counts failed logins only (PLAN §5.2, F7). Successful logins never use up a limit, and a
 * stranger's wrong passwords block only the stranger's address, not the account's owner. The
 * per-account ceiling is high, so locking an owner out takes sustained effort from many
 * addresses, while guessing across a botnet still stops.
 */
export interface LoginAttemptLimiter {
  /** Throws {@link RateLimitedError} while either counter is at its limit. */
  assertAllowed(email: string, clientIp: string): Promise<void>;
  recordFailure(email: string, clientIp: string): Promise<void>;
  /** Clears this address's count for the account; the per-account count runs out on its own. */
  recordSuccess(email: string, clientIp: string): Promise<void>;
}

/** Hashed, so Redis never holds email addresses. */
function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function clientKey(email: string, clientIp: string): string {
  return `${KEY_PREFIX}:client:${digest(`${clientIp}\n${email}`)}`;
}

function accountKey(email: string): string {
  return `${KEY_PREFIX}:account:${digest(email)}`;
}

@Injectable()
export class RedisLoginAttemptLimiter implements LoginAttemptLimiter {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async assertAllowed(email: string, clientIp: string): Promise<void> {
    const [client, account] = await this.redis.mget(clientKey(email, clientIp), accountKey(email));
    if (
      Number(client ?? 0) >= LOGIN_FAILURES_PER_CLIENT ||
      Number(account ?? 0) >= LOGIN_FAILURES_PER_ACCOUNT
    ) {
      throw new RateLimitedError('Too many failed logins, try again later');
    }
  }

  async recordFailure(email: string, clientIp: string): Promise<void> {
    const client = clientKey(email, clientIp);
    const account = accountKey(email);
    // NX: the window starts at the first failure and is not extended by later ones.
    await this.redis
      .multi()
      .incr(client)
      .pexpire(client, CLIENT_WINDOW_MS, 'NX')
      .incr(account)
      .pexpire(account, ACCOUNT_WINDOW_MS, 'NX')
      .exec();
  }

  async recordSuccess(email: string, clientIp: string): Promise<void> {
    await this.redis.del(clientKey(email, clientIp));
  }
}
