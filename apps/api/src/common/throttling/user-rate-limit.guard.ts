import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerStorage } from '@nestjs/throttler';

import { currentUserFromContext } from '../auth/current-user.decorator.js';
import { RateLimitedError } from '../errors/domain-error.js';

const USER_RATE_LIMIT = 'pawmap:user-rate-limit';

export interface UserRateLimitRule {
  /** Names the bucket, so two operations do not share one. */
  readonly name: string;
  readonly limit: number;
  /** Window in milliseconds; a user over the limit is also blocked this long. */
  readonly ttl: number;
}

/**
 * A limit per authenticated account, on top of the per-IP one. The app-wide throttler runs
 * before any auth guard and cannot see the user, so this guard runs after `GqlAuthGuard`
 * (method guards follow class guards) and counts in the same Redis storage.
 */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    @Inject(ThrottlerStorage) private readonly storage: ThrottlerStorage,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.get<UserRateLimitRule | undefined>(
      USER_RATE_LIMIT,
      context.getHandler(),
    );
    if (rule === undefined) {
      return true;
    }
    const { userId } = currentUserFromContext(context);
    // The storage prefixes the throttler name, so the Redis key is `throttle:<rule>:user:<id>`.
    const { isBlocked } = await this.storage.increment(
      `user:${userId}`,
      rule.ttl,
      rule.limit,
      rule.ttl,
      rule.name,
    );
    if (isBlocked) {
      throw new RateLimitedError();
    }
    return true;
  }
}

/** Limits a handler per user; the class must already be behind an auth guard. */
export function RateLimitPerUser(rule: UserRateLimitRule): MethodDecorator {
  return applyDecorators(SetMetadata(USER_RATE_LIMIT, rule), UseGuards(UserRateLimitGuard));
}
