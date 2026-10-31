import { apiFailureSchema, apiSuccessSchema } from '@pawmap/shared-types';
import { z } from 'zod';

import { ApiRequestError } from './api-error';

const NETWORK_MESSAGE = 'Could not reach pawmap. Check your connection and try again.';
const SERVER_MESSAGE = 'Something went wrong on our side. Please try again.';
/** The envelope first, then `data` with the caller's schema (keeps the result type exact). */
const SUCCESS_ENVELOPE = apiSuccessSchema(z.unknown());

export interface RequestJsonOptions<T extends z.ZodType> {
  readonly schema: T;
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  /** Sent as `Authorization: Bearer …`. */
  readonly accessToken?: string;
  /** Empty in the browser: calls stay same-origin through the Next.js rewrites (PLAN §3.1). */
  readonly baseUrl?: string;
  /** Give up after this long (reported as a network error); a hung call must not hold a lock. */
  readonly timeoutMs?: number;
}

/**
 * Calls a REST endpoint and unwraps the `{ success, data, error, meta }` envelope. Cookies are
 * same-origin, so the refresh cookie reaches `/api/v1/auth/*`. Throws {@link ApiRequestError}.
 */
export async function requestJson<T extends z.ZodType>(
  path: string,
  options: RequestJsonOptions<T>,
): Promise<z.infer<T>> {
  const response = await send(path, options);
  const body = await readJson(response);
  const failure = apiFailureSchema.safeParse(body);
  if (failure.success) {
    const { code, message } = failure.data.error;
    throw new ApiRequestError(response.status, code, message);
  }
  const envelope = SUCCESS_ENVELOPE.safeParse(body);
  const data = envelope.success ? options.schema.safeParse(envelope.data.data) : undefined;
  if (!data?.success) {
    throw new ApiRequestError(response.status, 'INTERNAL_SERVER_ERROR', SERVER_MESSAGE);
  }
  return data.data;
}

async function send<T extends z.ZodType>(
  path: string,
  options: RequestJsonOptions<T>,
): Promise<Response> {
  const headers = new Headers({ accept: 'application/json' });
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (options.accessToken !== undefined) {
    headers.set('authorization', `Bearer ${options.accessToken}`);
  }
  try {
    return await fetch(`${options.baseUrl ?? ''}${path}`, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      ...(options.timeoutMs === undefined
        ? {}
        : { signal: AbortSignal.timeout(options.timeoutMs) }),
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new ApiRequestError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}
