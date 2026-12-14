import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { RateLimitedError } from '../errors/domain-error.js';
import { requestResponseOf } from '../graphql/request-context.js';

/**
 * The app-wide throttler guard, for REST and GraphQL alike. The stock guard reads the request
 * with `switchToHttp()`, which in a resolver returns the root value; this one takes it from the
 * GraphQL context, so the same trackers (F5 `clientIp`) key GraphQL calls on the real browser.
 * Each root field of an operation is counted. Over the limit it throws `RATE_LIMITED`.
 */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  protected override getRequestResponse(context: ExecutionContext): {
    req: Record<string, unknown>;
    res: Record<string, unknown>;
  } {
    const { req, res } = requestResponseOf(context);
    return { req, res } as unknown as {
      req: Record<string, unknown>;
      res: Record<string, unknown>;
    };
  }

  protected override throwThrottlingException(): Promise<void> {
    return Promise.reject(new RateLimitedError());
  }
}
