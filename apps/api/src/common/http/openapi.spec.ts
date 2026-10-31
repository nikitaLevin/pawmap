import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { openApiEnvelope, OPENAPI_FAILURE, openApiInput } from './openapi.js';

describe('OpenAPI schemas from zod', () => {
  it('describes request bodies with their validation rules', () => {
    const schema = openApiInput(z.object({ name: z.string().min(1).max(40) }));

    expect(schema).toMatchObject({
      type: 'object',
      required: ['name'],
      properties: { name: { type: 'string', minLength: 1, maxLength: 40 } },
    });
  });

  it('wraps response data in the success envelope', () => {
    const schema = openApiEnvelope(z.object({ id: z.string() }));

    expect(schema).toMatchObject({
      properties: { success: { enum: [true] }, data: { properties: { id: { type: 'string' } } } },
    });
  });

  it('describes the failure envelope with the shared error codes', () => {
    expect(JSON.stringify(OPENAPI_FAILURE)).toContain('EMAIL_NOT_VERIFIED');
  });
});
