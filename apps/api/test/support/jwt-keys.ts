import { generateKeyPairSync } from 'node:crypto';

const RSA_MODULUS_BITS = 2048;

let cached: string | undefined;

/** A throwaway RS256 signing key (PKCS#8 PEM), generated once per test process. */
export function testJwtPrivateKey(): string {
  cached ??= generateKeyPairSync('rsa', {
    modulusLength: RSA_MODULUS_BITS,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  }).privateKey;
  return cached;
}
