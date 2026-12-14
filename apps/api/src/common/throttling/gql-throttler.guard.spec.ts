import { Reflector } from '@nestjs/core';
import { type ThrottlerModuleOptions, type ThrottlerStorage } from '@nestjs/throttler';
import { describe, expect, it, vi } from 'vitest';

import {
  graphqlExecutionContext,
  httpExecutionContext,
} from '../../test-support/execution-context.js';
import { RateLimitedError } from '../errors/domain-error.js';
import { GqlThrottlerGuard } from './gql-throttler.guard.js';
import { createIpTracker } from './trackers.js';

const LIMIT = 2;
const WEB_MACHINE = 'fdaa:e5:6bf0:a7b:263:c304:1ab6:2';
const FLY_PROXY_6PN = 'fdaa:e5:6bf0:0:1::2';
const PEER = '::ffff:172.16.13.98';

/** A fixed-window counter per key, like `RedisThrottlerStorage` without the TTLs. */
function memoryStorage(): ThrottlerStorage {
  const hits = new Map<string, number>();
  return {
    increment: (key, ttl, limit, blockDuration) => {
      const total = (hits.get(key) ?? 0) + 1;
      hits.set(key, total);
      const isBlocked = total > limit;
      return Promise.resolve({
        totalHits: total,
        timeToExpire: ttl / 1000,
        isBlocked,
        timeToBlockExpire: isBlocked ? blockDuration / 1000 : 0,
      });
    },
  };
}

async function createGuard(): Promise<GqlThrottlerGuard> {
  const options: ThrottlerModuleOptions = {
    throttlers: [
      {
        name: 'default',
        ttl: 60_000,
        limit: LIMIT,
        getTracker: createIpTracker({ warnOnPeerFallback: false, warn: vi.fn() }),
      },
    ],
  };
  const guard = new GqlThrottlerGuard(options, memoryStorage(), new Reflector());
  await guard.onModuleInit();
  return guard;
}

/** A browser behind the web app's rewrite, with the header shapes seen in production. */
function viaWeb(browser: string) {
  return {
    req: {
      headers: {
        'fly-client-ip': WEB_MACHINE,
        'x-forwarded-for': `${browser}, ${WEB_MACHINE}, ${FLY_PROXY_6PN}`,
      },
      ip: PEER,
    },
    res: { header: vi.fn() },
  };
}

async function callTimes(guard: GqlThrottlerGuard, count: number, browser: string) {
  for (let call = 1; call < count; call += 1) {
    await guard.canActivate(graphqlExecutionContext(viaWeb(browser)));
  }
  return guard.canActivate(graphqlExecutionContext(viaWeb(browser)));
}

describe('GqlThrottlerGuard', () => {
  it('limits a GraphQL caller by the browser address forwarded through the web app (F5)', async () => {
    const guard = await createGuard();

    await expect(callTimes(guard, LIMIT + 1, '203.0.113.7')).rejects.toThrow(RateLimitedError);
  });

  it('gives two browsers behind the web app separate GraphQL buckets', async () => {
    const guard = await createGuard();
    await expect(callTimes(guard, LIMIT + 1, '203.0.113.7')).rejects.toThrow(RateLimitedError);

    await expect(callTimes(guard, 1, '198.51.100.9')).resolves.toBe(true);
  });

  it('sets the rate-limit headers on the GraphQL response', async () => {
    const guard = await createGuard();
    const call = viaWeb('203.0.113.7');

    await guard.canActivate(graphqlExecutionContext(call));

    expect(call.res.header).toHaveBeenCalledWith('X-RateLimit-Remaining', LIMIT - 1);
  });

  it('still limits REST calls, with the same domain error', async () => {
    const guard = await createGuard();
    const rest = () => httpExecutionContext(viaWeb('203.0.113.8'));
    await guard.canActivate(rest());
    await guard.canActivate(rest());

    await expect(guard.canActivate(rest())).rejects.toThrow(RateLimitedError);
  });
});
