import { describe, expect, it } from 'vitest';

import { databaseEnvSchema, InvalidEnvError, parseEnv } from './env.js';

const VALID_SOURCE = {
  DATABASE_URL: 'postgres://pawmap:pawmap@localhost:5432/pawmap',
  REDIS_URL: 'redis://localhost:6379',
};

describe('parseEnv', () => {
  it('applies defaults when only the required connection URLs are set', () => {
    const env = parseEnv(VALID_SOURCE);

    expect(env).toEqual({
      NODE_ENV: 'development',
      PORT: 3001,
      LOG_LEVEL: 'info',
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
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*REDIS_URL/);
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
