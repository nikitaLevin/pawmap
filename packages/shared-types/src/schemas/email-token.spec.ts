import { describe, expect, it } from 'vitest';

import { PASSWORD_MIN_LENGTH } from '../constants.js';
import {
  emailTokenSchema,
  forgotPasswordInputSchema,
  resetPasswordInputSchema,
  verifyEmailInputSchema,
} from './email-token.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const SECRET = 'A'.repeat(43);
const VALID_TOKEN = `${TOKEN_ID}.${SECRET}`;

describe('emailTokenSchema', () => {
  it('splits a link token into its selector (row id) and secret', () => {
    expect(emailTokenSchema.parse(VALID_TOKEN)).toEqual({ id: TOKEN_ID, secret: SECRET });
  });

  it('accepts the base64url alphabet in the secret', () => {
    const secret = `${'a'.repeat(20)}-_${'9'.repeat(21)}`;

    expect(emailTokenSchema.safeParse(`${TOKEN_ID}.${secret}`).success).toBe(true);
  });

  it.each([
    ['an empty string', ''],
    ['a token without a selector', SECRET],
    ['a selector that is not a uuid', `not-a-uuid.${SECRET}`],
    ['a secret that is too short', `${TOKEN_ID}.${'A'.repeat(42)}`],
    ['a secret that is too long', `${TOKEN_ID}.${'A'.repeat(44)}`],
    ['a secret outside base64url', `${TOKEN_ID}.${'A'.repeat(42)}=`],
    ['a second separator', `${TOKEN_ID}.${SECRET}.x`],
    ['surrounding whitespace', ` ${VALID_TOKEN} `],
  ])('rejects %s', (_label, value) => {
    expect(emailTokenSchema.safeParse(value).success).toBe(false);
  });
});

describe('verifyEmailInputSchema', () => {
  it('parses the token from the body', () => {
    expect(verifyEmailInputSchema.parse({ token: VALID_TOKEN }).token).toEqual({
      id: TOKEN_ID,
      secret: SECRET,
    });
  });

  it('rejects a body without a token', () => {
    expect(verifyEmailInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('forgotPasswordInputSchema', () => {
  it('canonicalises the email like login does', () => {
    expect(forgotPasswordInputSchema.parse({ email: ' Alex@Example.com ' })).toEqual({
      email: 'alex@example.com',
    });
  });

  it('rejects a malformed email', () => {
    expect(forgotPasswordInputSchema.safeParse({ email: 'alex' }).success).toBe(false);
  });
});

describe('resetPasswordInputSchema', () => {
  it('accepts a token and a new password that meets the password rules', () => {
    const parsed = resetPasswordInputSchema.parse({
      token: VALID_TOKEN,
      newPassword: 'correct horse battery',
    });

    expect(parsed).toEqual({
      token: { id: TOKEN_ID, secret: SECRET },
      newPassword: 'correct horse battery',
    });
  });

  it('rejects a new password shorter than the minimum', () => {
    const result = resetPasswordInputSchema.safeParse({
      token: VALID_TOKEN,
      newPassword: 'x'.repeat(PASSWORD_MIN_LENGTH - 1),
    });

    expect(result.success).toBe(false);
  });
});
