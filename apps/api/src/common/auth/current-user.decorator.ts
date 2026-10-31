import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import { UnauthenticatedError } from '../errors/domain-error.js';
import { type AuthPrincipal } from './auth-principal.js';

/** Reads the principal `JwtAuthGuard` resolved. HTTP only for now; GraphQL joins in step 7. */
export function currentUserFromContext(context: ExecutionContext): AuthPrincipal {
  const request = context.switchToHttp().getRequest<{ user?: AuthPrincipal }>();
  if (request.user === undefined) {
    // A route that forgot JwtAuthGuard must fail closed, not run with an undefined user.
    throw new UnauthenticatedError();
  }
  return request.user;
}

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  currentUserFromContext(context),
);
