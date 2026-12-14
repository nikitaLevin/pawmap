import { ThrottlerException } from '@nestjs/throttler';
import { GraphQLError, type GraphQLFormattedError } from 'graphql';
import { describe, expect, it } from 'vitest';

import { ConflictError, EmailNotVerifiedError, ValidationError } from '../errors/domain-error.js';
import { toGraphQLFormattedError } from './gql-error.mapper.js';

const LOCATION = { line: 1, column: 3 };

/** What Apollo hands `formatError` for an error a resolver threw. */
function resolverError(original: Error): {
  formatted: GraphQLFormattedError;
  error: GraphQLError;
} {
  const error = new GraphQLError(original.message, { originalError: original, path: ['me'] });
  return {
    formatted: {
      message: original.message,
      locations: [LOCATION],
      path: ['me'],
      extensions: { code: 'INTERNAL_SERVER_ERROR', stacktrace: ['at secret.ts:1'] },
    },
    error,
  };
}

/** What Apollo hands `formatError` for a parse, validation or variable error. */
function requestError(
  code: string,
  message: string,
): {
  formatted: GraphQLFormattedError;
  error: GraphQLError;
} {
  return {
    formatted: { message, locations: [LOCATION], extensions: { code } },
    error: new GraphQLError(message, { extensions: { code } }),
  };
}

describe('toGraphQLFormattedError', () => {
  it.each([
    [new ConflictError('Email is already registered'), 'CONFLICT'],
    [new EmailNotVerifiedError(), 'EMAIL_NOT_VERIFIED'],
    [new ValidationError('Invalid input: bio: too long'), 'BAD_USER_INPUT'],
  ])('puts the code of the domain error %s in extensions.code', (original, code) => {
    const { formatted, error } = resolverError(original);

    const result = toGraphQLFormattedError(formatted, error);

    expect(result).toEqual({
      message: original.message,
      locations: [LOCATION],
      path: ['me'],
      extensions: { code },
    });
  });

  it('maps a Nest HTTP exception (the throttler’s 429) to its code', () => {
    const { formatted, error } = resolverError(new ThrottlerException());

    expect(toGraphQLFormattedError(formatted, error).extensions).toEqual({ code: 'RATE_LIMITED' });
  });

  it('hides an unexpected error behind a generic INTERNAL_SERVER_ERROR', () => {
    const { formatted, error } = resolverError(new Error('connect ECONNREFUSED 10.0.0.5:5432'));

    const result = toGraphQLFormattedError(formatted, error);

    expect(result.message).toBe('Internal server error');
    expect(result.extensions).toEqual({ code: 'INTERNAL_SERVER_ERROR' });
  });

  it('never returns a stack trace', () => {
    const { formatted, error } = resolverError(new ConflictError());

    expect(toGraphQLFormattedError(formatted, error).extensions).not.toHaveProperty('stacktrace');
  });

  it.each([
    'GRAPHQL_PARSE_FAILED',
    'GRAPHQL_VALIDATION_FAILED',
    'BAD_USER_INPUT',
    'BAD_REQUEST',
    'OPERATION_RESOLUTION_FAILURE',
    'PERSISTED_QUERY_NOT_SUPPORTED',
  ])('reports the request error %s as BAD_USER_INPUT and keeps its message', (code) => {
    const { formatted, error } = requestError(
      code,
      'Field "role" is not defined by type "UpdateMeInput".',
    );

    expect(toGraphQLFormattedError(formatted, error)).toEqual({
      message: 'Field "role" is not defined by type "UpdateMeInput".',
      locations: [LOCATION],
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('treats Apollo’s wrapped validation error (originalError is graphql-js’s own) as a request error', () => {
    const message = 'Cannot query field "passwordHash" on type "Me".';
    const fromGraphqlJs = new GraphQLError(message);
    const wrappedByApollo = new GraphQLError(message, {
      originalError: fromGraphqlJs,
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });

    const result = toGraphQLFormattedError(
      { message, locations: [LOCATION], extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } },
      wrappedByApollo,
    );

    expect(result).toEqual({
      message,
      locations: [LOCATION],
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('hides a GraphQLError a resolver or library threw with its own code', () => {
    const thrown = new GraphQLError('upstream said no', { extensions: { code: 'UPSTREAM_DOWN' } });
    const wrapped = new GraphQLError(thrown.message, { originalError: thrown, path: ['me'] });

    const result = toGraphQLFormattedError(
      { message: thrown.message, path: ['me'], extensions: { code: 'UPSTREAM_DOWN' } },
      wrapped,
    );

    expect(result).toEqual({
      message: 'Internal server error',
      path: ['me'],
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
  });

  it('finds a domain error under nested GraphQLError wrappers', () => {
    const domain = new ConflictError();
    const inner = new GraphQLError(domain.message, { originalError: domain });
    const outer = new GraphQLError(domain.message, { originalError: inner });

    const result = toGraphQLFormattedError({ message: domain.message }, outer);

    expect(result.extensions).toEqual({ code: 'CONFLICT' });
  });

  it('hides a request error with an unknown code behind INTERNAL_SERVER_ERROR', () => {
    const { formatted, error } = requestError(
      'INTERNAL_SERVER_ERROR',
      'Context creation failed: db',
    );

    expect(toGraphQLFormattedError(formatted, error)).toEqual({
      message: 'Internal server error',
      locations: [LOCATION],
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
  });

  it('accepts an error that is not a GraphQLError at all', () => {
    const formatted: GraphQLFormattedError = { message: 'boom' };

    expect(toGraphQLFormattedError(formatted, 'boom')).toEqual({
      message: 'Internal server error',
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
  });
});
