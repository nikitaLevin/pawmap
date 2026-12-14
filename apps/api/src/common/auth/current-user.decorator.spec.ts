import { type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { graphqlExecutionContext } from '../../test-support/execution-context.js';
import { UnauthenticatedError } from '../errors/domain-error.js';
import { currentUserFromContext } from './current-user.decorator.js';

function httpContext(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('currentUserFromContext', () => {
  it('returns the principal JwtAuthGuard put on the request', () => {
    const principal = { userId: 'u1', emailVerified: false };

    expect(currentUserFromContext(httpContext(principal))).toBe(principal);
  });

  it('throws when used on a route without JwtAuthGuard, instead of returning undefined', () => {
    expect(() => currentUserFromContext(httpContext(undefined))).toThrow(UnauthenticatedError);
  });

  it('reads the principal GqlAuthGuard put on the request in the GraphQL context', () => {
    const principal = { userId: 'u1', emailVerified: true };

    expect(currentUserFromContext(graphqlExecutionContext({ req: { user: principal }, res: {} }))).toBe(
      principal,
    );
  });

  it('throws in the GraphQL context when the resolver has no auth guard', () => {
    expect(() =>
      currentUserFromContext(graphqlExecutionContext({ req: {}, res: {} })),
    ).toThrow(UnauthenticatedError);
  });
});
