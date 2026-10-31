import { loginInputSchema, registerInputSchema } from '@pawmap/shared-types';
import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/shared/api/api-error';

import { authFormErrorMap, submitErrorMessage } from './form-errors';

function messages(schema: typeof registerInputSchema | typeof loginInputSchema, input: object) {
  const result = schema.safeParse(input, { error: authFormErrorMap });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('authFormErrorMap', () => {
  it('words the shared rules for people', () => {
    expect(
      messages(registerInputSchema, { email: 'x', password: 'short', displayName: ' ' }),
    ).toEqual(['Enter a valid email address.', 'Use at least 8 characters.', 'Enter your name.']);
  });

  it('words an overlong value', () => {
    expect(
      messages(registerInputSchema, {
        email: 'a@b.co',
        password: 'x'.repeat(200),
        displayName: 'y'.repeat(80),
      }),
    ).toEqual(['Use at most 128 characters.', 'Use at most 50 characters.']);
  });

  it('asks for a password at login, where only emptiness is checked', () => {
    expect(messages(loginInputSchema, { email: 'a@b.co', password: '' })).toEqual([
      'Enter your password.',
    ]);
  });
});

describe('submitErrorMessage', () => {
  it('shows the API’s message for a client error', () => {
    expect(
      submitErrorMessage(new ApiRequestError(409, 'CONFLICT', 'Email is already registered')),
    ).toBe('Email is already registered');
  });

  it('hides server internals behind a generic message', () => {
    expect(submitErrorMessage(new ApiRequestError(500, 'INTERNAL_SERVER_ERROR', 'boom'))).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('uses a generic message for anything unexpected', () => {
    expect(submitErrorMessage(new Error('x'))).toBe('Something went wrong. Please try again.');
  });
});
