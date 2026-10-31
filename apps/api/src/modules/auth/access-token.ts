import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import { type AuthPrincipal } from '../../common/auth/auth-principal.js';
import { JWT_KEYS, type JwtKeys } from './jwt-keys.js';

export const ACCESS_TOKEN_ALGORITHM = 'RS256';
export const ACCESS_TOKEN_TTL_S = 900;

/** Claims of a verified access token (PLAN §9 step 4): `sub`, `ev`, `iat`, `exp`. */
const accessTokenClaimsSchema = z.object({
  sub: z.uuid(),
  ev: z.boolean(),
  iat: z.number(),
  exp: z.number(),
});

export interface SignedAccessToken {
  readonly token: string;
  /** Lifetime in seconds. */
  readonly expiresIn: number;
}

/** Maps claims whose signature was already verified; `null` when their shape is wrong. */
export function principalFromClaims(claims: unknown): AuthPrincipal | null {
  const parsed = accessTokenClaimsSchema.safeParse(claims);
  return parsed.success ? { userId: parsed.data.sub, emailVerified: parsed.data.ev } : null;
}

/**
 * Signs short-lived access JWTs with the private key. Verification (passport-jwt) needs only the
 * public key, so a component that verifies tokens can never mint them.
 */
@Injectable()
export class AccessTokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(JWT_KEYS) private readonly keys: JwtKeys,
  ) {}

  async sign(principal: AuthPrincipal): Promise<SignedAccessToken> {
    const token = await this.jwt.signAsync(
      { sub: principal.userId, ev: principal.emailVerified },
      {
        privateKey: this.keys.privateKey,
        algorithm: ACCESS_TOKEN_ALGORITHM,
        expiresIn: ACCESS_TOKEN_TTL_S,
      },
    );
    return { token, expiresIn: ACCESS_TOKEN_TTL_S };
  }
}
