import { type ApiErrorCode } from '@pawmap/shared-types';

/** `NETWORK_ERROR`: the request never got an answer (offline, DNS, connection reset). */
export type RequestErrorCode = ApiErrorCode | 'NETWORK_ERROR';

/** A failed API call. `message` is the API's user-facing text, or a generic one. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: RequestErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}
