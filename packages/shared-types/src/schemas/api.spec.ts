import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { API_ERROR_CODES, apiFailureSchema, apiResponseSchema, apiSuccessSchema } from './api.js';

const itemSchema = z.object({ name: z.string() });

describe('apiSuccessSchema', () => {
  it('accepts a success envelope whose data matches the payload schema', () => {
    const result = apiSuccessSchema(itemSchema).safeParse({
      success: true,
      data: { name: 'Rex' },
      error: null,
      meta: null,
    });

    expect(result.success).toBe(true);
  });

  it('rejects a success envelope whose data does not match the payload schema', () => {
    const result = apiSuccessSchema(itemSchema).safeParse({
      success: true,
      data: { name: 42 },
      error: null,
      meta: null,
    });

    expect(result.success).toBe(false);
  });

  it('rejects a success envelope that also carries an error', () => {
    const result = apiSuccessSchema(itemSchema).safeParse({
      success: true,
      data: { name: 'Rex' },
      error: { code: 'NOT_FOUND', message: 'Not found' },
      meta: null,
    });

    expect(result.success).toBe(false);
  });
});

describe('apiFailureSchema', () => {
  it('accepts a failure envelope with a known error code', () => {
    const result = apiFailureSchema.safeParse({
      success: false,
      data: null,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Service is not ready' },
      meta: null,
    });

    expect(result.success).toBe(true);
  });

  it('rejects an error code outside the shared list', () => {
    const result = apiFailureSchema.safeParse({
      success: false,
      data: null,
      error: { code: 'TEAPOT', message: 'I am a teapot' },
      meta: null,
    });

    expect(result.success).toBe(false);
  });
});

describe('apiResponseSchema', () => {
  it('narrows on the success flag', () => {
    const schema = apiResponseSchema(itemSchema);

    const ok = schema.parse({ success: true, data: { name: 'Rex' }, error: null, meta: null });
    const failed = schema.parse({
      success: false,
      data: null,
      error: { code: 'NOT_FOUND', message: 'Not found' },
      meta: null,
    });

    expect(ok.success && ok.data.name).toBe('Rex');
    expect(!failed.success && failed.error.code).toBe('NOT_FOUND');
  });
});

describe('API_ERROR_CODES', () => {
  it('includes every code the plan maps domain errors to', () => {
    expect(API_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'UNAUTHENTICATED',
        'FORBIDDEN',
        'NOT_FOUND',
        'CONFLICT',
        'RATE_LIMITED',
        'BAD_USER_INPUT',
        'EMAIL_NOT_VERIFIED',
        'DEMO_ACCOUNT',
        'SERVICE_UNAVAILABLE',
        'INTERNAL_SERVER_ERROR',
      ]),
    );
  });
});
