import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';

import { describe, expect, it } from 'vitest';

import { testJwtPrivateKey } from '../../test/support/jwt-keys.js';
import { databaseEnvSchema, InvalidEnvError, parseEnv } from './env.js';

const VALID_SOURCE = {
  DATABASE_URL: 'postgres://pawmap:pawmap@localhost:5432/pawmap',
  REDIS_URL: 'redis://localhost:6379',
  JWT_PRIVATE_KEY: testJwtPrivateKey(),
  WEB_ORIGIN: 'http://localhost:3000',
};

function ecPrivateKey(): string {
  return generateKeyPairSync('ec', {
    namedCurve: 'P-256',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  }).privateKey;
}

function rsaPrivateKey(modulusLength: number): string {
  return generateKeyPairSync('rsa', {
    modulusLength,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  }).privateKey;
}

describe('parseEnv JWT_PRIVATE_KEY', () => {
  it('turns escaped \\n sequences into newlines, as single-line env values need', () => {
    const escaped = VALID_SOURCE.JWT_PRIVATE_KEY.replaceAll('\n', '\\n');

    const env = parseEnv({ ...VALID_SOURCE, JWT_PRIVATE_KEY: escaped });

    expect(env.JWT_PRIVATE_KEY).toBe(VALID_SOURCE.JWT_PRIVATE_KEY);
  });

  it('is required', () => {
    const { JWT_PRIVATE_KEY: _omitted, ...source } = VALID_SOURCE;

    expect(() => parseEnv(source)).toThrow(/JWT_PRIVATE_KEY/);
  });

  it('rejects a value that is not a PEM private key', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, JWT_PRIVATE_KEY: 'not-a-key' })).toThrow(
      /JWT_PRIVATE_KEY/,
    );
  });

  it('rejects a non-RSA key, because access tokens are signed with RS256', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, JWT_PRIVATE_KEY: ecPrivateKey() })).toThrow(
      /JWT_PRIVATE_KEY/,
    );
  });

  it('rejects an RSA key shorter than 2048 bits', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, JWT_PRIVATE_KEY: rsaPrivateKey(1024) })).toThrow(
      /JWT_PRIVATE_KEY/,
    );
  });

  it('never echoes the key material in the error', () => {
    const weakKey = rsaPrivateKey(1024);
    const keyLine = weakKey.split('\n')[1] ?? '';

    expect(() => parseEnv({ ...VALID_SOURCE, JWT_PRIVATE_KEY: weakKey })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(keyLine) as unknown }),
    );
  });
});

describe('parseEnv JWT_PRIVATE_KEY in production', () => {
  const devKey = (): string => {
    const dotenv = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
    return parseDotenv(dotenv).JWT_PRIVATE_KEY ?? '';
  };

  it('refuses the public dev key from .env.example', () => {
    expect(() =>
      parseEnv({ ...VALID_SOURCE, NODE_ENV: 'production', JWT_PRIVATE_KEY: devKey() }),
    ).toThrow(/JWT_PRIVATE_KEY: is the public development key/);
  });

  it('never echoes the dev key material in the error', () => {
    const keyLine = devKey().replaceAll('\\n', '\n').split('\n')[1] ?? '';

    expect(() =>
      parseEnv({ ...VALID_SOURCE, NODE_ENV: 'production', JWT_PRIVATE_KEY: devKey() }),
    ).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(keyLine) as unknown }),
    );
  });

  it('accepts a key of its own', () => {
    const env = parseEnv({
      ...VALID_SOURCE,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://pawmap.example',
    });

    expect(env.NODE_ENV).toBe('production');
  });

  it.each(['development', 'test'])('accepts the dev key when NODE_ENV is %s', (nodeEnv) => {
    const env = parseEnv({ ...VALID_SOURCE, NODE_ENV: nodeEnv, JWT_PRIVATE_KEY: devKey() });

    expect(env.NODE_ENV).toBe(nodeEnv);
  });
});

describe('parseEnv', () => {
  it('applies defaults when only the required connection URLs are set', () => {
    const env = parseEnv(VALID_SOURCE);

    expect(env).toEqual({
      NODE_ENV: 'development',
      PORT: 3001,
      LOG_LEVEL: 'info',
      QUEUE_PREFIX: 'bull',
      ...VALID_SOURCE,
    });
  });

  it('coerces PORT from a string', () => {
    const env = parseEnv({ ...VALID_SOURCE, PORT: '8080' });

    expect(env.PORT).toBe(8080);
  });

  it('accepts a rediss:// URL for TLS connections', () => {
    const env = parseEnv({
      ...VALID_SOURCE,
      REDIS_URL: 'rediss://default:secret@redis.internal:6380',
    });

    expect(env.REDIS_URL).toBe('rediss://default:secret@redis.internal:6380');
  });

  it('names every missing variable in one error', () => {
    expect(() => parseEnv({})).toThrow(InvalidEnvError);
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*REDIS_URL[\s\S]*JWT_PRIVATE_KEY/);
  });

  it('rejects a database URL with a non-postgres scheme', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, DATABASE_URL: 'mysql://localhost/pawmap' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects a port outside the TCP range', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('never echoes the offending value, which may be a secret', () => {
    const secretUrl = 'mysql://admin:hunter2@db.internal/pawmap';

    expect(() => parseEnv({ ...VALID_SOURCE, DATABASE_URL: secretUrl })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('hunter2') as unknown }),
    );
  });

  it('validates against a narrower schema when one is given', () => {
    const env = parseEnv({ DATABASE_URL: VALID_SOURCE.DATABASE_URL }, databaseEnvSchema);

    expect(env).toEqual({ DATABASE_URL: VALID_SOURCE.DATABASE_URL });
  });
});

describe('parseEnv FLY_APP_NAME', () => {
  it('is set by Fly on every machine and read as is', () => {
    expect(parseEnv({ ...VALID_SOURCE, FLY_APP_NAME: 'pawmap-api' }).FLY_APP_NAME).toBe(
      'pawmap-api',
    );
  });

  it('is absent off Fly (local development, compose, tests)', () => {
    expect(parseEnv(VALID_SOURCE).FLY_APP_NAME).toBeUndefined();
  });
});

describe('parseEnv WEB_ORIGIN (emailed links)', () => {
  it('is required, because links must never come from the request Host header', () => {
    const { WEB_ORIGIN: _omitted, ...source } = VALID_SOURCE;

    expect(() => parseEnv(source)).toThrow(/WEB_ORIGIN/);
  });

  it('keeps only the origin of the configured URL', () => {
    const env = parseEnv({ ...VALID_SOURCE, WEB_ORIGIN: 'https://pawmap.example/app/?x=1' });

    expect(env.WEB_ORIGIN).toBe('https://pawmap.example');
  });

  it('rejects a scheme other than http or https', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, WEB_ORIGIN: 'javascript:alert(1)' })).toThrow(
      /WEB_ORIGIN/,
    );
  });

  it('requires https in production', () => {
    expect(() =>
      parseEnv({
        ...VALID_SOURCE,
        NODE_ENV: 'production',
        JWT_PRIVATE_KEY: rsaPrivateKey(2048),
        WEB_ORIGIN: 'http://pawmap.example',
      }),
    ).toThrow(/WEB_ORIGIN: must be https in production/);
  });
});

describe('parseEnv QUEUE_PREFIX', () => {
  it("defaults to BullMQ's own prefix, which the worker uses too", () => {
    expect(parseEnv(VALID_SOURCE).QUEUE_PREFIX).toBe('bull');
  });

  it('refuses characters that would change the Redis key layout', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, QUEUE_PREFIX: 'a:b' })).toThrow(/QUEUE_PREFIX/);
  });
});
