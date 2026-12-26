import { type Request, type Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnauthenticatedError } from '../../common/errors/domain-error.js';
import { AuthController } from './auth.controller.js';
import { type EmailVerificationService } from './email/email-verification.service.js';
import { type PasswordResetService } from './email/password-reset.service.js';
import { type AuthResult, type AuthService } from './auth.service.js';
import { REFRESH_COOKIE_NAME } from './refresh-cookie.js';

const RESULT: AuthResult = {
  session: {
    accessToken: 'access',
    tokenType: 'Bearer',
    expiresIn: 900,
    user: {
      id: '0192f5a0-0000-7000-8000-000000000001',
      email: 'alex@example.com',
      displayName: 'Alex',
      emailVerified: false,
      role: 'user',
    },
  },
  refreshToken: {
    token: 'refresh-2',
    familyId: 'family-1',
    expiresAt: new Date('2026-11-30T12:00:00.000Z'),
  },
};

interface FakeResponse {
  readonly cookie: ReturnType<typeof vi.fn>;
  readonly clearCookie: ReturnType<typeof vi.fn>;
}

function response(): FakeResponse {
  return { cookie: vi.fn(), clearCookie: vi.fn() };
}

function asResponse(res: FakeResponse): Response {
  return res as unknown as Response;
}

function requestFrom(ip: string): Request {
  return { headers: { 'fly-client-ip': ip }, cookies: {} } as unknown as Request;
}

function requestWithCookie(token?: string): Request {
  return { cookies: token === undefined ? {} : { [REFRESH_COOKIE_NAME]: token } } as Request;
}

describe('AuthController', () => {
  let auth: {
    register: ReturnType<typeof vi.fn>;
    login: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
    logout: ReturnType<typeof vi.fn>;
  };
  let controller: AuthController;
  let verification: { verify: ReturnType<typeof vi.fn>; resend: ReturnType<typeof vi.fn> };
  let passwordReset: { request: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    verification = {
      verify: vi.fn(() => Promise.resolve()),
      resend: vi.fn(() => Promise.resolve()),
    };
    passwordReset = {
      request: vi.fn(() => Promise.resolve()),
      reset: vi.fn(() => Promise.resolve()),
    };
    auth = {
      register: vi.fn(() => Promise.resolve(RESULT)),
      login: vi.fn(() => Promise.resolve(RESULT)),
      refresh: vi.fn(() => Promise.resolve(RESULT)),
      logout: vi.fn(() => Promise.resolve()),
    };
    controller = new AuthController(
      auth as unknown as AuthService,
      verification as unknown as EmailVerificationService,
      passwordReset as unknown as PasswordResetService,
    );
  });

  describe('email flows', () => {
    const PARTS = { id: '00000000-0000-7000-8000-000000000e01', secret: 'A'.repeat(43) };

    it('verify-email consumes the token and returns no session', async () => {
      await expect(controller.verifyEmail({ token: PARTS })).resolves.toBeNull();
      expect(verification.verify).toHaveBeenCalledWith(PARTS);
    });

    it('resend acts for the signed-in user only', async () => {
      await controller.resendVerification({ userId: 'user-1', emailVerified: false });

      expect(verification.resend).toHaveBeenCalledWith('user-1');
    });

    it('forgot-password answers null whatever the service learns', async () => {
      await expect(controller.forgotPassword({ email: 'alex@example.com' })).resolves.toBeNull();
      expect(passwordReset.request).toHaveBeenCalledWith('alex@example.com');
    });

    it('reset-password passes the token and the new password through', async () => {
      await expect(
        controller.resetPassword({ token: PARTS, newPassword: 'new password 1' }),
      ).resolves.toBeNull();
      expect(passwordReset.reset).toHaveBeenCalledWith(PARTS, 'new password 1');
    });
  });

  it('register returns the session and puts the refresh token only in the cookie', async () => {
    const res = response();

    const body = await controller.register(
      { email: 'alex@example.com', password: 'correct horse', displayName: 'Alex' },
      asResponse(res),
    );

    expect(body).toBe(RESULT.session);
    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      'refresh-2',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('login passes the client address on for the failed-attempt limit', async () => {
    const res = response();

    await controller.login(
      { email: 'alex@example.com', password: 'correct horse' },
      requestFrom('203.0.113.7'),
      asResponse(res),
    );

    expect(auth.login).toHaveBeenCalledWith(
      { email: 'alex@example.com', password: 'correct horse' },
      '203.0.113.7',
    );
  });

  it('login sets the refresh cookie', async () => {
    const res = response();

    await controller.login(
      { email: 'alex@example.com', password: 'correct horse' },
      requestFrom('203.0.113.7'),
      asResponse(res),
    );

    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, 'refresh-2', expect.anything());
  });

  it('refresh passes the cookie value on and sets the rotated cookie', async () => {
    const res = response();

    await controller.refresh(requestWithCookie('refresh-1'), asResponse(res));

    expect(auth.refresh).toHaveBeenCalledWith('refresh-1');
    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, 'refresh-2', expect.anything());
  });

  it('refresh clears the cookie and rethrows when the token is rejected', async () => {
    const res = response();
    auth.refresh.mockRejectedValueOnce(new UnauthenticatedError());

    await expect(controller.refresh(requestWithCookie('stale'), asResponse(res))).rejects.toThrow(
      UnauthenticatedError,
    );
    expect(res.clearCookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, expect.anything());
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('refresh keeps the cookie on a transient failure, since the session is still valid', async () => {
    const res = response();
    auth.refresh.mockRejectedValueOnce(new Error('connection reset'));

    await expect(controller.refresh(requestWithCookie('valid'), asResponse(res))).rejects.toThrow(
      'connection reset',
    );
    expect(res.clearCookie).not.toHaveBeenCalled();
  });

  it('logout revokes the cookie’s session, clears the cookie and returns null', async () => {
    const res = response();

    const body = await controller.logout(requestWithCookie('refresh-1'), asResponse(res));

    expect(auth.logout).toHaveBeenCalledWith('refresh-1');
    expect(res.clearCookie).toHaveBeenCalledOnce();
    expect(body).toBeNull();
  });
});
