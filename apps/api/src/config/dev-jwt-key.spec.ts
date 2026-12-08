import { createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';

import { describe, expect, it } from 'vitest';

import { testJwtPrivateKey } from '../../test/support/jwt-keys.js';
import { DEV_JWT_KEY_FINGERPRINT, isDevJwtKey, publicKeyFingerprint } from './dev-jwt-key.js';

/** The dev key is read from the files that ship it, so this spec never adds another copy. */
function readDevKey(): string {
  const dotenv = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
  const key = parseDotenv(dotenv).JWT_PRIVATE_KEY ?? '';
  return key.replaceAll('\\n', '\n');
}

function readComposeKey(): string {
  const compose = readFileSync(new URL('../../../../docker/compose.yml', import.meta.url), 'utf8');
  const key = /JWT_PRIVATE_KEY: "([^"]+)"/.exec(compose)?.[1] ?? '';
  return key.replaceAll('\\n', '\n');
}

describe('DEV_JWT_KEY_FINGERPRINT', () => {
  it('matches the dev key in apps/api/.env.example', () => {
    expect(publicKeyFingerprint(readDevKey())).toBe(DEV_JWT_KEY_FINGERPRINT);
  });

  it('matches the dev key in docker/compose.yml', () => {
    expect(publicKeyFingerprint(readComposeKey())).toBe(DEV_JWT_KEY_FINGERPRINT);
  });
});

describe('isDevJwtKey', () => {
  it('recognises the dev key', () => {
    expect(isDevJwtKey(readDevKey())).toBe(true);
  });

  it('recognises the dev key re-encoded as PKCS#1, because it compares public keys, not strings', () => {
    const pkcs1 = createPrivateKey(readDevKey())
      .export({ type: 'pkcs1', format: 'pem' })
      .toString();

    expect(isDevJwtKey(pkcs1)).toBe(true);
  });

  it('does not flag any other key', () => {
    expect(isDevJwtKey(testJwtPrivateKey())).toBe(false);
  });

  it('does not flag a value that is not a key (the key schema reports that)', () => {
    expect(isDevJwtKey('not-a-key')).toBe(false);
  });
});
