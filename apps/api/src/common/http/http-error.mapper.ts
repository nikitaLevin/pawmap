import { HttpException, HttpStatus } from '@nestjs/common';
import { type ApiErrorCode, type ApiFailure } from '@pawmap/shared-types';

import { DomainError } from '../errors/domain-error.js';

export interface HttpError {
  readonly status: number;
  readonly body: ApiFailure;
}

const STATUS_BY_CODE: Readonly<Record<ApiErrorCode, HttpStatus>> = {
  BAD_USER_INPUT: HttpStatus.BAD_REQUEST,
  UNAUTHENTICATED: HttpStatus.UNAUTHORIZED,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  EMAIL_NOT_VERIFIED: HttpStatus.FORBIDDEN,
  DEMO_ACCOUNT: HttpStatus.FORBIDDEN,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  CONFLICT: HttpStatus.CONFLICT,
  RATE_LIMITED: HttpStatus.TOO_MANY_REQUESTS,
  SERVICE_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  INTERNAL_SERVER_ERROR: HttpStatus.INTERNAL_SERVER_ERROR,
};

/** Codes for the 4xx statuses Nest itself raises; any other 4xx is treated as bad input. */
const CODE_BY_CLIENT_STATUS: ReadonlyMap<number, ApiErrorCode> = new Map([
  [HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED'],
  [HttpStatus.FORBIDDEN, 'FORBIDDEN'],
  [HttpStatus.NOT_FOUND, 'NOT_FOUND'],
  [HttpStatus.CONFLICT, 'CONFLICT'],
  [HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED'],
]);

const SERVICE_UNAVAILABLE_STATUS: number = HttpStatus.SERVICE_UNAVAILABLE;
const FIRST_SERVER_ERROR_STATUS: number = HttpStatus.INTERNAL_SERVER_ERROR;

function failure(status: number, code: ApiErrorCode, message: string): HttpError {
  return { status, body: { success: false, data: null, error: { code, message }, meta: null } };
}

const INTERNAL_ERROR = failure(
  HttpStatus.INTERNAL_SERVER_ERROR,
  'INTERNAL_SERVER_ERROR',
  'Internal server error',
);

function fromHttpException(exception: HttpException): HttpError {
  const status = exception.getStatus();
  if (status === SERVICE_UNAVAILABLE_STATUS) {
    return failure(status, 'SERVICE_UNAVAILABLE', 'Service unavailable');
  }
  if (status >= FIRST_SERVER_ERROR_STATUS) {
    return INTERNAL_ERROR;
  }
  return failure(status, CODE_BY_CLIENT_STATUS.get(status) ?? 'BAD_USER_INPUT', exception.message);
}

/**
 * Maps anything thrown by a handler to an HTTP status and failure envelope. Domain errors and
 * client-side Nest exceptions keep their message; everything else becomes a generic 500 so
 * internals (SQL, hosts, stack traces) never reach the client.
 */
export function toHttpError(exception: unknown): HttpError {
  if (exception instanceof DomainError) {
    return failure(STATUS_BY_CODE[exception.code], exception.code, exception.message);
  }
  if (exception instanceof HttpException) {
    return fromHttpException(exception);
  }
  return INTERNAL_ERROR;
}
