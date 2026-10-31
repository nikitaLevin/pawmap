import { type SchemaObject } from '@nestjs/swagger';
import { apiFailureSchema, apiSuccessSchema } from '@pawmap/shared-types';
import { z } from 'zod';

/**
 * OpenAPI 3.0 schema from a shared zod schema, so Swagger documents exactly the rules the
 * `ZodValidationPipe` enforces (PLAN §3.1). `io: 'input'` describes what clients send.
 */
export function openApiInput(schema: z.ZodType): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'input' }) as SchemaObject;
}

/** The success envelope around `data`, as clients receive it. */
export function openApiEnvelope(data: z.ZodType): SchemaObject {
  return z.toJSONSchema(apiSuccessSchema(data), { target: 'openapi-3.0' }) as SchemaObject;
}

export const OPENAPI_FAILURE = z.toJSONSchema(apiFailureSchema, {
  target: 'openapi-3.0',
}) as SchemaObject;
