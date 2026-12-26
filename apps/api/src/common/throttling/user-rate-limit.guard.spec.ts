import { Reflector } from '@nestjs/core';
import { type ThrottlerStorage } from '@nestjs/throttler';
import { describe, expect, it, vi } from 'vitest';

import { graphqlExecutionContext } from '../../test-support/execution-context.js';
import { RateLimitedError, UnauthenticatedError } from '../errors/domain-error.js';
import { RateLimitPerUser, UserRateLimitGuard } from './user-rate-limit.guard.js';

const RULE = { name: 'update-me', limit: 2, ttl: 60_000 };

/** Handlers as Nest sees them: the functions method decorators store their metadata on. */
function limitedHandler(): void {
  // Only its metadata matters.
}
function unlimitedHandler(): void {
  // No rule: the guard lets it through.
}
RateLimitPerUser(RULE)(limitedHandler, 'updateMe', { value: limitedHandler });

const COOLDOWN = { name: 'resend-cooldown', limit: 1, ttl: 60_000 };
const DAILY = { name: 'resend-daily', limit: 5, ttl: 86_400_000 };
function twoWindowHandler(): void {
  // A short cooldown and a daily cap on the same handler.
}
RateLimitPerUser(COOLDOWN, DAILY)(twoWindowHandler, 'resend', { value: twoWindowHandler });

function storage(blocked: boolean) {
  const increment = vi.fn(() =>
    Promise.resolve({ totalHits: 1, timeToExpire: 60, isBlocked: blocked, timeToBlockExpire: 0 }),
  );
  const store: ThrottlerStorage = { increment };
  return { store, increment };
}

function contextFor(user: unknown, handler = limitedHandler) {
  return graphqlExecutionContext({ req: { user }, res: {}, handler });
}

const USER = { userId: '0192f5a0-0000-7000-8000-000000000001', emailVerified: false };

describe('UserRateLimitGuard', () => {
  it('counts the call against the authenticated user under the rule’s name and window', async () => {
    const { store, increment } = storage(false);
    const guard = new UserRateLimitGuard(store, new Reflector());

    await expect(guard.canActivate(contextFor(USER))).resolves.toBe(true);

    expect(increment).toHaveBeenCalledWith(
      `user:${USER.userId}`,
      RULE.ttl,
      RULE.limit,
      RULE.ttl,
      'update-me',
    );
  });

  it('refuses with RATE_LIMITED once the user is over the limit', async () => {
    const guard = new UserRateLimitGuard(storage(true).store, new Reflector());

    await expect(guard.canActivate(contextFor(USER))).rejects.toThrow(RateLimitedError);
  });

  it('fails closed when no authenticated user is on the request', async () => {
    const guard = new UserRateLimitGuard(storage(false).store, new Reflector());

    await expect(guard.canActivate(contextFor(undefined))).rejects.toThrow(UnauthenticatedError);
  });

  it('lets a handler without a rule through without counting', async () => {
    const { store, increment } = storage(false);
    const guard = new UserRateLimitGuard(store, new Reflector());

    await expect(guard.canActivate(contextFor(USER, unlimitedHandler))).resolves.toBe(true);
    expect(increment).not.toHaveBeenCalled();
  });

  it('counts every rule of a handler, each in its own bucket', async () => {
    const { store, increment } = storage(false);
    const guard = new UserRateLimitGuard(store, new Reflector());

    await expect(guard.canActivate(contextFor(USER, twoWindowHandler))).resolves.toBe(true);

    expect(increment).toHaveBeenCalledTimes(2);
    expect(increment).toHaveBeenCalledWith(
      `user:${USER.userId}`,
      COOLDOWN.ttl,
      COOLDOWN.limit,
      COOLDOWN.ttl,
      COOLDOWN.name,
    );
    expect(increment).toHaveBeenCalledWith(
      `user:${USER.userId}`,
      DAILY.ttl,
      DAILY.limit,
      DAILY.ttl,
      DAILY.name,
    );
  });

  it('stops at the first rule that blocks, so a cooldown hit does not use up the daily cap', async () => {
    const { store, increment } = storage(true);
    const guard = new UserRateLimitGuard(store, new Reflector());

    await expect(guard.canActivate(contextFor(USER, twoWindowHandler))).rejects.toThrow(
      RateLimitedError,
    );
    expect(increment).toHaveBeenCalledTimes(1);
  });
});
