import { type CookieOptions } from 'express';

import { API_PREFIX } from '../../common/http/api-prefix.js';
import { type IssuedRefreshToken } from './refresh-token.service.js';

export const REFRESH_COOKIE_NAME = 'pawmap_refresh';

/**
 * The cookie is sent only to the auth routes, never readable by scripts, and never sent
 * cross-site (PLAN §3.1). The web app proxies `/api/v1` through its own origin, so Strict works.
 */
const ATTRIBUTES: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: `/${API_PREFIX}/auth`,
};

interface CookieWriter {
  cookie(name: string, value: string, options: CookieOptions): unknown;
}

interface CookieClearer {
  clearCookie(name: string, options: CookieOptions): unknown;
}

interface CookieReader {
  readonly cookies?: Readonly<Record<string, unknown>>;
}

export function setRefreshCookie(
  res: CookieWriter,
  token: Pick<IssuedRefreshToken, 'token' | 'expiresAt'>,
): void {
  res.cookie(REFRESH_COOKIE_NAME, token.token, { ...ATTRIBUTES, expires: token.expiresAt });
}

/** Browsers only drop a cookie when path and flags match the ones it was set with. */
export function clearRefreshCookie(res: CookieClearer): void {
  res.clearCookie(REFRESH_COOKIE_NAME, ATTRIBUTES);
}

export function readRefreshCookie(req: CookieReader): string | undefined {
  const value = req.cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
