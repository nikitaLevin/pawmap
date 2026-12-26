import { describe, expect, it } from 'vitest';

import { parseWorkerEnv } from './env.js';

const REQUIRED = {
  REDIS_URL: 'redis://localhost:6379',
  MAIL_TRANSPORT: 'smtp',
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'Caniva <no-reply@caniva.local>',
};

describe('parseWorkerEnv', () => {
  it('applies defaults; the health port matches fly/notifications.toml', () => {
    expect(parseWorkerEnv(REQUIRED)).toEqual({
      ...REQUIRED,
      NODE_ENV: 'development',
      HEALTH_PORT: 8080,
      LOG_LEVEL: 'info',
      QUEUE_PREFIX: 'bull',
    });
  });

  it('coerces HEALTH_PORT from a string', () => {
    expect(parseWorkerEnv({ ...REQUIRED, HEALTH_PORT: '9090' }).HEALTH_PORT).toBe(9090);
  });

  it.each(['-1', '65536', 'abc', '80.5'])(
    'rejects HEALTH_PORT=%s and names the variable',
    (value) => {
      expect(() => parseWorkerEnv({ ...REQUIRED, HEALTH_PORT: value })).toThrow(
        /Invalid environment[\s\S]*HEALTH_PORT/,
      );
    },
  );

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseWorkerEnv(REQUIRED))).toBe(true);
  });

  it('requires REDIS_URL, where the jobs are', () => {
    const { REDIS_URL: _omitted, ...source } = REQUIRED;

    expect(() => parseWorkerEnv(source)).toThrow(/REDIS_URL/);
  });

  it('requires SMTP_URL for the smtp transport (Mailpit locally)', () => {
    const { SMTP_URL: _omitted, ...source } = REQUIRED;

    expect(() => parseWorkerEnv(source)).toThrow(/SMTP_URL/);
  });

  it('requires RESEND_API_KEY for the resend transport', () => {
    expect(() => parseWorkerEnv({ ...REQUIRED, MAIL_TRANSPORT: 'resend' })).toThrow(
      /RESEND_API_KEY/,
    );
  });

  it('requires a sender address for any transport that sends', () => {
    const { MAIL_FROM: _omitted, ...source } = REQUIRED;

    expect(() => parseWorkerEnv(source)).toThrow(/MAIL_FROM/);
  });

  it('boots with mail disabled and nothing else, until a sending domain is set up', () => {
    const env = parseWorkerEnv({ REDIS_URL: REQUIRED.REDIS_URL, MAIL_TRANSPORT: 'disabled' });

    expect(env.MAIL_TRANSPORT).toBe('disabled');
  });

  it('never echoes a secret value in the error', () => {
    const source = { ...REQUIRED, MAIL_TRANSPORT: 'resend', RESEND_API_KEY: 're_x', MAIL_FROM: '' };

    expect(() => parseWorkerEnv(source)).toThrow(/MAIL_FROM/);
    expect(() => parseWorkerEnv(source)).not.toThrow(/re_x/);
  });
});
