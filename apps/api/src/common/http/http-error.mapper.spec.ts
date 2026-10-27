import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  ConflictError,
  DemoAccountError,
  EmailNotVerifiedError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ServiceUnavailableError,
  UnauthenticatedError,
  ValidationError,
} from '../errors/domain-error.js';
import { toHttpError } from './http-error.mapper.js';

describe('toHttpError', () => {
  it.each([
    [new ValidationError('Name is too long'), 400, 'BAD_USER_INPUT'],
    [new UnauthenticatedError(), 401, 'UNAUTHENTICATED'],
    [new ForbiddenError(), 403, 'FORBIDDEN'],
    [new EmailNotVerifiedError(), 403, 'EMAIL_NOT_VERIFIED'],
    [new DemoAccountError(), 403, 'DEMO_ACCOUNT'],
    [new NotFoundError(), 404, 'NOT_FOUND'],
    [new ConflictError(), 409, 'CONFLICT'],
    [new RateLimitedError(), 429, 'RATE_LIMITED'],
    [new ServiceUnavailableError(), 503, 'SERVICE_UNAVAILABLE'],
  ] as const)('maps %o to %i %s', (error, status, code) => {
    const result = toHttpError(error);

    expect(result).toEqual({
      status,
      body: { success: false, data: null, error: { code, message: error.message }, meta: null },
    });
  });

  it('keeps the message of a client-side Nest HttpException', () => {
    const result = toHttpError(new NotFoundException('Cannot GET /nope'));

    expect(result.status).toBe(404);
    expect(result.body.error).toEqual({ code: 'NOT_FOUND', message: 'Cannot GET /nope' });
  });

  it('maps an unlisted 4xx HttpException to BAD_USER_INPUT with its own status', () => {
    const result = toHttpError(new PayloadTooLargeException());

    expect(result.status).toBe(413);
    expect(result.body.error.code).toBe('BAD_USER_INPUT');
  });

  it('maps a Nest BadRequestException to BAD_USER_INPUT', () => {
    const result = toHttpError(new BadRequestException('Unexpected token in JSON'));

    expect(result.body.error).toEqual({
      code: 'BAD_USER_INPUT',
      message: 'Unexpected token in JSON',
    });
  });

  it('maps a 503 HttpException to SERVICE_UNAVAILABLE', () => {
    const result = toHttpError(new ServiceUnavailableException('db pool exhausted at 10.0.0.3'));

    expect(result.status).toBe(503);
    expect(result.body.error).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
    });
  });

  it('hides the message of a 5xx HttpException', () => {
    const result = toHttpError(new HttpException('stack: at Pool.connect', HttpStatus.BAD_GATEWAY));

    expect(result.status).toBe(500);
    expect(result.body.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
  });

  it('keeps the status and message of a client error raised by Express middleware', () => {
    // body-parser rejects bodies over its limit with an http-errors error, not an HttpException.
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      statusCode: 413,
      expose: true,
      type: 'entity.too.large',
    });

    const result = toHttpError(tooLarge);

    expect(result.status).toBe(413);
    expect(result.body.error).toEqual({
      code: 'BAD_USER_INPUT',
      message: 'request entity too large',
    });
  });

  it('maps an exposed 401 middleware error to its listed code', () => {
    const unauthorized = Object.assign(new Error('Unauthorized'), { status: 401, expose: true });

    expect(toHttpError(unauthorized).body.error.code).toBe('UNAUTHENTICATED');
  });

  it.each([
    ['a non-exposed client status', { status: 400, expose: false }],
    ['an exposed server status', { status: 502, expose: true }],
    ['a non-numeric status', { status: '413', expose: true }],
  ])('hides the message of an error with %s', (_case, fields) => {
    const result = toHttpError(Object.assign(new Error('upstream 10.0.0.3 refused'), fields));

    expect(result.status).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('maps any other thrown value to a generic 500 without leaking its message', () => {
    const result = toHttpError(new Error('relation "users" does not exist'));

    expect(result).toEqual({
      status: 500,
      body: {
        success: false,
        data: null,
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
        meta: null,
      },
    });
  });

  it('handles thrown non-Error values', () => {
    expect(toHttpError('boom').status).toBe(500);
  });
});
