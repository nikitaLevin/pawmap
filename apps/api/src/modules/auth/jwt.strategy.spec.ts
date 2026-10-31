import { describe, expect, it } from 'vitest';

import { testJwtPrivateKey } from '../../../test/support/jwt-keys.js';
import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { deriveJwtKeys } from './jwt-keys.js';
import { JwtStrategy } from './jwt.strategy.js';

const USER_ID = '0192f5a0-0000-7000-8000-000000000001';

describe('JwtStrategy.validate', () => {
  const strategy = new JwtStrategy(deriveJwtKeys(testJwtPrivateKey()));

  it('turns verified claims into the request principal without a DB lookup', () => {
    expect(strategy.validate({ sub: USER_ID, ev: false, iat: 1, exp: 2 })).toEqual({
      userId: USER_ID,
      emailVerified: false,
    });
  });

  it('rejects a correctly signed token whose claims have the wrong shape', () => {
    expect(() => strategy.validate({ sub: USER_ID, ev: 'yes', iat: 1, exp: 2 })).toThrow(
      UnauthenticatedError,
    );
  });
});
