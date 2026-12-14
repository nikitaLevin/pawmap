import { describe, expect, it } from 'vitest';

import {
  DISPLAY_NAME_MAX,
  EMAIL_MAX,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../constants.js';
import {
  authSessionSchema,
  emailSchema,
  loginInputSchema,
  passwordSchema,
  registerInputSchema,
} from './auth.js';

const VALID_REGISTER = {
  email: 'alex@example.com',
  password: 'correct horse battery',
  displayName: 'Alex',
};

describe('emailSchema', () => {
  it('trims and lower-cases the address so lookups are canonical', () => {
    expect(emailSchema.parse('  Alex@Example.COM ')).toBe('alex@example.com');
  });

  it('rejects a string that is not an email address', () => {
    expect(emailSchema.safeParse('alex.example.com').success).toBe(false);
  });

  it('rejects an address longer than the RFC 5321 limit', () => {
    const local = 'a'.repeat(64);
    const domain = `${'b'.repeat(EMAIL_MAX)}.com`;

    expect(emailSchema.safeParse(`${local}@${domain}`).success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('accepts a password of exactly the minimum length', () => {
    expect(passwordSchema.safeParse('x'.repeat(PASSWORD_MIN_LENGTH)).success).toBe(true);
  });

  it('rejects a password one character short of the minimum', () => {
    expect(passwordSchema.safeParse('x'.repeat(PASSWORD_MIN_LENGTH - 1)).success).toBe(false);
  });

  it('rejects a password over the maximum, which bounds hashing cost', () => {
    expect(passwordSchema.safeParse('x'.repeat(PASSWORD_MAX_LENGTH + 1)).success).toBe(false);
  });

  it('keeps surrounding spaces, which are part of the password', () => {
    expect(passwordSchema.parse('  spaced out  ')).toBe('  spaced out  ');
  });
});

describe('registerInputSchema', () => {
  it('accepts a valid registration and trims the display name', () => {
    const input = registerInputSchema.parse({ ...VALID_REGISTER, displayName: '  Alex  ' });

    expect(input).toEqual(VALID_REGISTER);
  });

  it('rejects a blank display name', () => {
    expect(registerInputSchema.safeParse({ ...VALID_REGISTER, displayName: '   ' }).success).toBe(
      false,
    );
  });

  it('rejects a display name over the column limit', () => {
    const displayName = 'x'.repeat(DISPLAY_NAME_MAX + 1);

    expect(registerInputSchema.safeParse({ ...VALID_REGISTER, displayName }).success).toBe(false);
  });

  it('drops unknown keys such as a role, so clients cannot set it', () => {
    const input = registerInputSchema.parse({ ...VALID_REGISTER, role: 'admin' });

    expect(input).not.toHaveProperty('role');
  });
});

describe('loginInputSchema', () => {
  it('accepts any non-empty password, so old passwords keep working if the rules change', () => {
    expect(
      loginInputSchema.safeParse({ email: 'alex@example.com', password: 'short' }).success,
    ).toBe(true);
  });

  it('rejects an empty password', () => {
    expect(loginInputSchema.safeParse({ email: 'alex@example.com', password: '' }).success).toBe(
      false,
    );
  });
});

describe('authSessionSchema', () => {
  it('describes the bearer session returned by register, login and refresh', () => {
    const session = {
      accessToken: 'header.payload.signature',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: {
        id: '0192f5a0-0000-7000-8000-000000000000',
        email: 'alex@example.com',
        displayName: 'Alex',
        emailVerified: false,
        role: 'user',
      },
    };

    expect(authSessionSchema.parse(session)).toEqual(session);
  });
});

describe('registerInputSchema display name characters', () => {
  it('refuses a display name with a right-to-left override at registration too', () => {
    const result = registerInputSchema.safeParse({ ...VALID_REGISTER, displayName: 'Alex‮' });

    expect(result.success).toBe(false);
  });
});
