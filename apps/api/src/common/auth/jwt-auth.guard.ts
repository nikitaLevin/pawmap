import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { DomainError, UnauthenticatedError } from '../errors/domain-error.js';
import { type AuthPrincipal } from './auth-principal.js';

/**
 * REST guard for routes that need a valid access token. Puts the {@link AuthPrincipal} on
 * `request.user`; read it with `@CurrentUser()`.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  // Every failure (missing, expired, forged or malformed token) is the same generic
  // UNAUTHENTICATED; passport's reasons are not shown to clients.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the override must keep AuthGuard's generic signature
  override handleRequest<TUser = AuthPrincipal>(error: unknown, principal: unknown): TUser {
    if (error instanceof DomainError) {
      throw error;
    }
    if (error !== null && error !== undefined) {
      throw new UnauthenticatedError();
    }
    if (principal === false || principal === null || principal === undefined) {
      throw new UnauthenticatedError();
    }
    return principal as TUser;
  }
}
