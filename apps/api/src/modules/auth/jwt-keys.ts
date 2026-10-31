import { createPrivateKey, createPublicKey } from 'node:crypto';

/** Injection token for {@link JwtKeys}. */
export const JWT_KEYS = Symbol('JWT_KEYS');

/** The RS256 key pair for access tokens, both as PEM. */
export interface JwtKeys {
  readonly privateKey: string;
  readonly publicKey: string;
}

/** Derives the public key from the configured private key, so the pair can never mismatch. */
export function deriveJwtKeys(privateKeyPem: string): JwtKeys {
  const publicKey = createPublicKey(createPrivateKey(privateKeyPem))
    .export({ type: 'spki', format: 'pem' })
    .toString();
  return { privateKey: privateKeyPem, publicKey };
}
