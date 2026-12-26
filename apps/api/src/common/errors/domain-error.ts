import { type ApiErrorCode } from '@pawmap/shared-types';

/**
 * Base class for errors services throw on purpose. Each carries a shared error code; REST maps
 * it to an HTTP status (common/http), GraphQL to `extensions.code` (step 7). The message is
 * shown to clients, so it must never contain internals.
 */
export abstract class DomainError extends Error {
  abstract readonly code: ApiErrorCode;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends DomainError {
  readonly code = 'BAD_USER_INPUT';

  constructor(message = 'Invalid input') {
    super(message);
  }
}

export class UnauthenticatedError extends DomainError {
  readonly code = 'UNAUTHENTICATED';

  constructor(message = 'Authentication required') {
    super(message);
  }
}

export class ForbiddenError extends DomainError {
  readonly code = 'FORBIDDEN';

  constructor(message = 'Forbidden') {
    super(message);
  }
}

export class EmailNotVerifiedError extends DomainError {
  readonly code = 'EMAIL_NOT_VERIFIED';

  constructor(message = 'Verify your email address first') {
    super(message);
  }
}

export class DemoAccountError extends DomainError {
  readonly code = 'DEMO_ACCOUNT';

  constructor(message = 'Not available for demo accounts') {
    super(message);
  }
}

export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';

  constructor(message = 'Not found') {
    super(message);
  }
}

export class ConflictError extends DomainError {
  readonly code = 'CONFLICT';

  constructor(message = 'Conflict') {
    super(message);
  }
}

/**
 * One answer for every unusable emailed link: unknown, wrong secret, wrong purpose, already used
 * or expired. Telling them apart would help nobody but an attacker probing tokens.
 */
export class InvalidTokenError extends DomainError {
  readonly code = 'INVALID_TOKEN';

  constructor(message = 'This link is invalid or has expired. Request a new one.') {
    super(message);
  }
}

export class RateLimitedError extends DomainError {
  readonly code = 'RATE_LIMITED';

  constructor(message = 'Too many requests') {
    super(message);
  }
}

export class ServiceUnavailableError extends DomainError {
  readonly code = 'SERVICE_UNAVAILABLE';

  constructor(message = 'Service unavailable') {
    super(message);
  }
}
