import { z } from 'zod';

/**
 * Error codes shared by REST (`error.code`) and GraphQL (`extensions.code`), PLAN §3.1.
 * `INTERNAL_SERVER_ERROR` matches Apollo's code for unexpected failures.
 */
export const API_ERROR_CODES = [
  'BAD_USER_INPUT',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'EMAIL_NOT_VERIFIED',
  'DEMO_ACCOUNT',
  'NOT_FOUND',
  'CONFLICT',
  'INVALID_TOKEN',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_SERVER_ERROR',
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);

export const apiErrorSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string(),
});

const apiMetaSchema = z.record(z.string(), z.unknown()).nullable();

/** REST success envelope `{ success: true, data, error: null, meta }`. */
export function apiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
    error: z.null(),
    meta: apiMetaSchema,
  });
}

/** REST failure envelope `{ success: false, data: null, error, meta }`. */
export const apiFailureSchema = z.object({
  success: z.literal(false),
  data: z.null(),
  error: apiErrorSchema,
  meta: apiMetaSchema,
});

/** Either envelope, discriminated on `success`. */
export function apiResponseSchema<T extends z.ZodType>(dataSchema: T) {
  return z.discriminatedUnion('success', [apiSuccessSchema(dataSchema), apiFailureSchema]);
}

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
export type ApiMeta = z.infer<typeof apiMetaSchema>;
export type ApiFailure = z.infer<typeof apiFailureSchema>;
export interface ApiSuccess<T> {
  readonly success: true;
  readonly data: T;
  readonly error: null;
  readonly meta: ApiMeta;
}
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
