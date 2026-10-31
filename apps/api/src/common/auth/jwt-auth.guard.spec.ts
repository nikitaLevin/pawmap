import { describe, expect, it } from 'vitest';

import { ForbiddenError, UnauthenticatedError } from '../errors/domain-error.js';
import { type AuthPrincipal } from './auth-principal.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const PRINCIPAL: AuthPrincipal = {
  userId: '0192f5a0-0000-7000-8000-000000000001',
  emailVerified: true,
};

describe('JwtAuthGuard.handleRequest', () => {
  const guard = new JwtAuthGuard();

  it('returns the principal passport resolved', () => {
    expect(guard.handleRequest(null, PRINCIPAL)).toBe(PRINCIPAL);
  });

  it('throws UNAUTHENTICATED when there is no principal (missing, expired or forged token)', () => {
    expect(() => guard.handleRequest(null, false)).toThrow(UnauthenticatedError);
  });

  it('hides non-domain errors behind a generic UNAUTHENTICATED', () => {
    expect(() => guard.handleRequest(new Error('jwt malformed'), false)).toThrow(
      new UnauthenticatedError(),
    );
  });

  it('keeps a domain error raised while validating the claims', () => {
    expect(() => guard.handleRequest(new ForbiddenError(), false)).toThrow(ForbiddenError);
  });
});
