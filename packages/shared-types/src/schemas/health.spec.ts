import { describe, expect, it } from 'vitest';

import { healthResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('accepts an ok status', () => {
    const result = healthResponseSchema.safeParse({ status: 'ok' });

    expect(result.success).toBe(true);
  });

  it('rejects any status other than ok', () => {
    const result = healthResponseSchema.safeParse({ status: 'degraded' });

    expect(result.success).toBe(false);
  });

  it('rejects a payload without a status', () => {
    const result = healthResponseSchema.safeParse({});

    expect(result.success).toBe(false);
  });
});
