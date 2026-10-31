import { describe, expect, it, vi } from 'vitest';

import {
  clearRefreshCookie,
  readRefreshCookie,
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
} from './refresh-cookie.js';

const EXPIRES_AT = new Date('2026-11-30T12:00:00.000Z');
const ATTRIBUTES = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/v1/auth' };

describe('refresh cookie', () => {
  it('is httpOnly, Secure, SameSite=Strict, scoped to /api/v1/auth and expires with the token', () => {
    const res = { cookie: vi.fn() };

    setRefreshCookie(res, { token: 'opaque', expiresAt: EXPIRES_AT });

    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, 'opaque', {
      ...ATTRIBUTES,
      expires: EXPIRES_AT,
    });
  });

  it('is cleared with the same attributes, which browsers require to match', () => {
    const res = { clearCookie: vi.fn() };

    clearRefreshCookie(res);

    expect(res.clearCookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, ATTRIBUTES);
  });

  it('is read from the parsed cookies', () => {
    expect(readRefreshCookie({ cookies: { [REFRESH_COOKIE_NAME]: 'opaque' } })).toBe('opaque');
  });

  it('reads as missing when absent, empty or not a string', () => {
    expect(readRefreshCookie({ cookies: {} })).toBeUndefined();
    expect(readRefreshCookie({ cookies: { [REFRESH_COOKIE_NAME]: '' } })).toBeUndefined();
    expect(readRefreshCookie({ cookies: { [REFRESH_COOKIE_NAME]: ['a', 'b'] } })).toBeUndefined();
    expect(readRefreshCookie({})).toBeUndefined();
  });
});
