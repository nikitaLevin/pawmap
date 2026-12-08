import { createHash, createPublicKey } from 'node:crypto';

/**
 * SHA-256 of the public key (SPKI, DER) of the DEV ONLY signing key committed in
 * apps/api/.env.example and docker/compose.yml. That key is public, so production must
 * never boot with it. Comparing public keys catches the same key in any PEM encoding.
 * A hash of a public key is not a secret, hence the inline gitleaks allow.
 */
export const DEV_JWT_KEY_FINGERPRINT =
  '380b6c9956a794f7918eca37b2de4a3e39541595b1b5ac5b0ec2a5329386c376'; // gitleaks:allow

/** Hex SHA-256 of the SPKI DER public key derived from `privateKeyPem`. Throws on a non-key. */
export function publicKeyFingerprint(privateKeyPem: string): string {
  const spki = createPublicKey(privateKeyPem).export({ type: 'spki', format: 'der' });
  return createHash('sha256').update(spki).digest('hex');
}

/** True when `privateKeyPem` is the public dev key. A non-key is not the dev key. */
export function isDevJwtKey(privateKeyPem: string): boolean {
  try {
    return publicKeyFingerprint(privateKeyPem) === DEV_JWT_KEY_FINGERPRINT;
  } catch {
    return false;
  }
}
