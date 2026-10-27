import { describe, expect, it } from 'vitest';

import { LOG_REDACT_PATHS, SENSITIVE_LOG_KEYS } from './logging.js';

describe('LOG_REDACT_PATHS', () => {
  it('redacts every sensitive key both at the top level and one level deep', () => {
    for (const key of SENSITIVE_LOG_KEYS) {
      expect(LOG_REDACT_PATHS).toContain(key);
      expect(LOG_REDACT_PATHS).toContain(`*.${key}`);
    }
  });

  it('treats credentials and coordinates as sensitive (PLAN §3.5)', () => {
    expect(SENSITIVE_LOG_KEYS).toEqual(
      expect.arrayContaining([
        'password',
        'token',
        'authorization',
        'cookie',
        'lat',
        'lng',
        'latitude',
        'longitude',
      ]),
    );
  });

  it('redacts request credential headers and BullMQ job payloads', () => {
    expect(LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        'job.data',
      ]),
    );
  });
});
