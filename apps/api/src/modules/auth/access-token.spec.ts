import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';

import { testJwtPrivateKey } from '../../../test/support/jwt-keys.js';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_TTL_S,
  AccessTokenService,
  principalFromClaims,
} from './access-token.js';
import { deriveJwtKeys } from './jwt-keys.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';
const keys = deriveJwtKeys(testJwtPrivateKey());

function service(): AccessTokenService {
  return new AccessTokenService(new JwtService(), keys);
}

function decodeHeader(token: string): unknown {
  const [header = ''] = token.split('.');
  return JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
}

describe('AccessTokenService', () => {
  it('signs sub, ev, iat and exp with RS256 and a 15-minute lifetime', async () => {
    const signed = await service().sign({ userId: USER_ID, emailVerified: false });

    const claims = await new JwtService().verifyAsync<Record<string, unknown>>(signed.token, {
      publicKey: keys.publicKey,
      algorithms: [ACCESS_TOKEN_ALGORITHM],
    });
    expect(decodeHeader(signed.token)).toMatchObject({ alg: 'RS256' });
    expect(Object.keys(claims).sort()).toEqual(['ev', 'exp', 'iat', 'sub']);
    expect(claims).toMatchObject({ sub: USER_ID, ev: false });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(ACCESS_TOKEN_TTL_S);
    expect(signed.expiresIn).toBe(ACCESS_TOKEN_TTL_S);
  });

  it('carries the verified flag', async () => {
    const signed = await service().sign({ userId: USER_ID, emailVerified: true });

    const claims = new JwtService().decode<Record<string, unknown>>(signed.token);
    expect(claims.ev).toBe(true);
  });
});

describe('principalFromClaims', () => {
  it('maps verified claims to the request principal', () => {
    expect(principalFromClaims({ sub: USER_ID, ev: true, iat: 1, exp: 2 })).toEqual({
      userId: USER_ID,
      emailVerified: true,
    });
  });

  it('returns null when sub is not a UUID', () => {
    expect(principalFromClaims({ sub: 'admin', ev: true, iat: 1, exp: 2 })).toBeNull();
  });

  it('returns null when the ev claim is missing, rather than assuming unverified', () => {
    expect(principalFromClaims({ sub: USER_ID, iat: 1, exp: 2 })).toBeNull();
  });
});
