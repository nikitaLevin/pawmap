import { type ApiErrorCode } from '@pawmap/shared-types';
import { GraphQLError, type GraphQLFormattedError } from 'graphql';

import { toHttpError } from '../http/http-error.mapper.js';

/**
 * Apollo's codes for a request that failed before any resolver ran: it did not parse, did not
 * validate against the schema (unknown field, wrong type, depth limit), had bad variables, or
 * was not a valid GraphQL request. All of them are the client's mistake.
 */
const REQUEST_ERROR_CODES: ReadonlySet<string> = new Set([
  'GRAPHQL_PARSE_FAILED',
  'GRAPHQL_VALIDATION_FAILED',
  'BAD_USER_INPUT',
  'BAD_REQUEST',
  'OPERATION_RESOLUTION_FAILURE',
  'PERSISTED_QUERY_NOT_FOUND',
  'PERSISTED_QUERY_NOT_SUPPORTED',
]);

const INTERNAL_MESSAGE = 'Internal server error';

interface CodeAndMessage {
  readonly code: ApiErrorCode;
  readonly message: string;
}

/** A request error keeps its message (it describes the query); anything else is hidden. */
function fromRequestError(formatted: GraphQLFormattedError): CodeAndMessage {
  const code = formatted.extensions?.code;
  return typeof code === 'string' && REQUEST_ERROR_CODES.has(code)
    ? { code: 'BAD_USER_INPUT', message: formatted.message }
    : { code: 'INTERNAL_SERVER_ERROR', message: INTERNAL_MESSAGE };
}

/**
 * What actually went wrong: `originalError` followed through every GraphQLError wrapper.
 * Apollo wraps a parse or validation error in its own GraphQLError around graphql-js's, so the
 * root of a request error is a GraphQLError, while a resolver's root is what it threw.
 */
function rootCause(error: unknown): unknown {
  let current = error;
  while (current instanceof GraphQLError && current.originalError !== undefined) {
    current = current.originalError;
  }
  return current;
}

/**
 * Apollo's `formatError`: every error leaves with one of the shared `ApiErrorCode`s in
 * `extensions.code` and nothing else there (no stack trace, no exception details).
 * - A resolver or guard threw (the root cause is not a GraphQLError): the same mapping as
 *   REST (`toHttpError`), so a `DomainError` keeps its code and message, a client-side Nest
 *   exception (the throttler's 429) gets its code, and anything else is a generic 500.
 * - The request itself was invalid (the root cause is a GraphQLError with one of Apollo's
 *   request codes): `BAD_USER_INPUT`. Any other code is hidden as INTERNAL_SERVER_ERROR.
 */
export function toGraphQLFormattedError(
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError {
  const cause = rootCause(error);
  const { code, message }: CodeAndMessage =
    cause instanceof GraphQLError ? fromRequestError(formatted) : toHttpError(cause).body.error;
  return {
    message,
    ...(formatted.locations === undefined ? {} : { locations: formatted.locations }),
    ...(formatted.path === undefined ? {} : { path: formatted.path }),
    extensions: { code },
  };
}
