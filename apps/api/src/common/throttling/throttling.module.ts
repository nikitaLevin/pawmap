import { Logger, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { minutes, ThrottlerModule } from '@nestjs/throttler';
import { type Redis } from 'ioredis';

import { REDIS_CLIENT } from '../../infra/redis/redis-client.js';
import { RedisThrottlerStorage } from '../../infra/redis/redis-throttler.storage.js';
import { type Env } from '../../config/env.js';
import { ENV } from '../../config/env.module.js';
import { GqlThrottlerGuard } from './gql-throttler.guard.js';
import { createIpTracker, emailTracker, skipEmailThrottler } from './trackers.js';

/**
 * Throttler names; routes tighten them with `@Throttle({ [IP_THROTTLER]: … })`. The IP one is
 * `default` because a bare `@SkipThrottle()` and the plain `Retry-After` header apply only to that name.
 */
export const IP_THROTTLER = 'default';
export const EMAIL_THROTTLER = 'email';

const DEFAULT_IP_LIMIT_PER_MINUTE = 100;
const DEFAULT_EMAIL_LIMIT_PER_15_MIN = 20;
const EMAIL_WINDOW_MIN = 15;

const logger = new Logger('ClientIp');

/**
 * Rate limiting on every REST route and GraphQL root field (PLAN §5.2), counted in Redis.
 * Two throttlers:
 * - `default`: per client address, everywhere.
 * - `email`: per account named in the body (login, register; forgot-password in step 9),
 *   so spreading guesses over many addresses does not help.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [REDIS_CLIENT, ENV],
      useFactory: (redis: Redis, env: Env) => ({
        storage: new RedisThrottlerStorage(redis),
        throttlers: [
          {
            name: IP_THROTTLER,
            ttl: minutes(1),
            limit: DEFAULT_IP_LIMIT_PER_MINUTE,
            getTracker: createIpTracker({
              warnOnPeerFallback: env.FLY_APP_NAME !== undefined,
              warn: (context) => {
                logger.warn(context);
              },
            }),
          },
          {
            name: EMAIL_THROTTLER,
            ttl: minutes(EMAIL_WINDOW_MIN),
            limit: DEFAULT_EMAIL_LIMIT_PER_15_MIN,
            getTracker: emailTracker,
            skipIf: skipEmailThrottler,
          },
        ],
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: GqlThrottlerGuard }],
})
export class ThrottlingModule {}
