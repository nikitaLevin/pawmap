import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import { UnauthenticatedError } from '../errors/domain-error.js';
import { requestResponseOf } from '../graphql/request-context.js';
import { type AuthPrincipal } from './auth-principal.js';

/** Reads the principal `JwtAuthGuard` or `GqlAuthGuard` resolved, on REST and GraphQL alike. */
export function currentUserFromContext(context: ExecutionContext): AuthPrincipal {
  // The guard's passport strategy put an AuthPrincipal there (jwt.strategy.ts).
  const request = requestResponseOf(context).req as { user?: AuthPrincipal | undefined };
  if (request.user === undefined) {
    // A route that forgot JwtAuthGuard must fail closed, not run with an undefined user.
    throw new UnauthenticatedError();
  }
  return request.user;
}

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  currentUserFromContext(context),
);
