import { createPrivateKey, createPublicKey } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { testJwtPrivateKey } from '../../../test/support/jwt-keys.js';
import { deriveJwtKeys } from './jwt-keys.js';

describe('deriveJwtKeys', () => {
  it('derives the public key from the private key, so the two can never mismatch', () => {
    const pem = testJwtPrivateKey();

    const keys = deriveJwtKeys(pem);

    const expected = createPublicKey(createPrivateKey(pem)).export({ type: 'spki', format: 'pem' });
    expect(keys.publicKey).toBe(expected);
    expect(keys.privateKey).toBe(pem);
  });
});
