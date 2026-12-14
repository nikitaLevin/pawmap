import { Reflector } from '@nestjs/core';
import { type ThrottlerStorage } from '@nestjs/throttler';
import { describe, expect, it, vi } from 'vitest';

import { graphqlExecutionContext } from '../../test-support/execution-context.js';
import { RateLimitedError, UnauthenticatedError } from '../errors/domain-error.js';
import { RateLimitPerUser, UserRateLimitGuard } from './user-rate-limit.guard.js';

const RULE = { name: 'update-me', limit: 2, ttl: 60_000 };

class FakeResolver {
  @RateLimitPerUser(RULE)
  updateMe(): void {
    // Only its metadata matters.
  }

  undecorated(): void {
    // No rule: the guard lets it through.
  }
}

function storage(blocked: boolean): ThrottlerStorage {
  return {
    increment: vi.fn(() =>
      Promise.resolve({ totalHits: 1, timeToExpire: 60, isBlocked: blocked, timeToBlockExpire: 0 }),
    ),
  };
}

function contextFor(user: unknown, handler = FakeResolver.prototype.updateMe) {
  return graphqlExecutionContext({ req: { user }, res: {}, handler });
}

const USER = { userId: '0192f5a0-0000-7000-8000-000000000001', emailVerified: false };

describe('UserRateLimitGuard', () => {
  it('counts the call against the authenticated user under the rule’s name and window', async () => {
    const store = storage(false);
    const guard = new UserRateLimitGuard(store, new Reflector());

    await expect(guard.canActivate(contextFor(USER))).resolves.toBe(true);

    expect(store.increment).toHaveBeenCalledWith(
      `user-rate-limit:update-me:${USER.userId}`,
      RULE.ttl,
      RULE.limit,
      RULE.ttl,
      'update-me',
    );
  });

  it('refuses with RATE_LIMITED once the user is over the limit', async () => {
    const guard = new UserRateLimitGuard(storage(true), new Reflector());

    await expect(guard.canActivate(contextFor(USER))).rejects.toThrow(RateLimitedError);
  });

  it('fails closed when no authenticated user is on the request', async () => {
    const guard = new UserRateLimitGuard(storage(false), new Reflector());

    await expect(guard.canActivate(contextFor(undefined))).rejects.toThrow(UnauthenticatedError);
  });

  it('lets a handler without a rule through without counting', async () => {
    const store = storage(false);
    const guard = new UserRateLimitGuard(store, new Reflector());

    await expect(
      guard.canActivate(contextFor(USER, FakeResolver.prototype.undecorated)),
    ).resolves.toBe(true);
    expect(store.increment).not.toHaveBeenCalled();
  });
});
