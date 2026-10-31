import { Inject, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { ACCESS_TOKEN_ALGORITHM, principalFromClaims } from './access-token.js';
import { JWT_KEYS, type JwtKeys } from './jwt-keys.js';

/** Name `JwtAuthGuard` (and `GqlAuthGuard`, step 7) refer to. */
export const JWT_STRATEGY = 'jwt';

/**
 * Verifies `Authorization: Bearer` access tokens with the public key. The algorithm list is
 * pinned to RS256, so a token claiming HS256 (keyed with the public key) is refused.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, JWT_STRATEGY) {
  constructor(@Inject(JWT_KEYS) keys: JwtKeys) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: keys.publicKey,
      algorithms: [ACCESS_TOKEN_ALGORITHM],
      ignoreExpiration: false,
    });
  }

  validate(claims: unknown): AuthPrincipal {
    const principal = principalFromClaims(claims);
    if (principal === null) {
      throw new UnauthenticatedError();
    }
    return principal;
  }
}
