import { describe, expect, it } from 'vitest';

import { parseWorkerEnv } from './env.js';

describe('parseWorkerEnv', () => {
  it('defaults the health port to 8080, the internal port in fly/notifications.toml', () => {
    expect(parseWorkerEnv({})).toEqual({ HEALTH_PORT: 8080 });
  });

  it('coerces HEALTH_PORT from a string', () => {
    expect(parseWorkerEnv({ HEALTH_PORT: '9090' }).HEALTH_PORT).toBe(9090);
  });

  it.each(['-1', '65536', 'abc', '80.5'])(
    'rejects HEALTH_PORT=%s and names the variable',
    (value) => {
      expect(() => parseWorkerEnv({ HEALTH_PORT: value })).toThrow(
        /Invalid environment[\s\S]*HEALTH_PORT/,
      );
    },
  );

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseWorkerEnv({}))).toBe(true);
  });
});
