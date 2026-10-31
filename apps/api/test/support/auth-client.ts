import { randomBytes, randomUUID } from 'node:crypto';

import { Controller, Get, UseGuards } from '@nestjs/common';
import { apiSuccessSchema, type AuthSession, authSessionSchema } from '@pawmap/shared-types';
import request, { type Response } from 'supertest';

import { type AuthPrincipal } from '../../src/common/auth/auth-principal.js';
import { CurrentUser } from '../../src/common/auth/current-user.decorator.js';
import { JwtAuthGuard } from '../../src/common/auth/jwt-auth.guard.js';
import { REFRESH_COOKIE_NAME } from '../../src/modules/auth/refresh-cookie.js';
import { type HttpApp } from './test-app.js';

/** Six random 16-bit groups after the `2001:db8::/32` prefix. */
const IP_RANDOM_BYTES = 12;
const sessionEnvelopeSchema = apiSuccessSchema(authSessionSchema);

/** A route behind `JwtAuthGuard` that echoes the principal; mounted only in tests. */
@Controller('test/protected')
@UseGuards(JwtAuthGuard)
export class ProtectedTestController {
  @Get()
  whoAmI(@CurrentUser() principal: AuthPrincipal): AuthPrincipal {
    return principal;
  }
}

/**
 * A fresh public client address per call (IPv6 documentation range). Throttling is keyed by a
 * public `Fly-Client-IP`, so tests that send it get their own rate-limit buckets on the shared
 * Redis.
 */
export function uniqueIp(): string {
  const groups = randomBytes(IP_RANDOM_BYTES).toString('hex').match(/.{4}/g) ?? [];
  return `2001:db8:${groups.join(':')}`;
}

export function uniqueEmail(): string {
  return `owner-${randomUUID()}@example.com`;
}

export const PASSWORD = 'correct horse battery';

export interface RegisteredUser {
  readonly email: string;
  readonly session: AuthSession;
  readonly refreshToken: string;
}

export function post(app: HttpApp, path: string, ip = uniqueIp()): request.Test {
  return request(app.getHttpServer()).post(`/api/v1${path}`).set('Fly-Client-IP', ip);
}

export function withRefreshCookie(test: request.Test, token: string): request.Test {
  return test.set('Cookie', `${REFRESH_COOKIE_NAME}=${token}`);
}

/** The `Set-Cookie` line for the refresh cookie, if the response set one. */
export function refreshSetCookie(response: Response): string | undefined {
  const header: unknown = response.headers['set-cookie'];
  const lines = Array.isArray(header) ? (header as string[]) : [];
  return lines.find((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`));
}

export function refreshTokenFrom(response: Response): string {
  const line = refreshSetCookie(response);
  const value = line?.split(';', 1)[0]?.slice(REFRESH_COOKIE_NAME.length + 1);
  if (value === undefined || value === '') {
    throw new Error(`No refresh cookie in the response (status ${String(response.status)})`);
  }
  return decodeURIComponent(value);
}

export function sessionFrom(response: Response): AuthSession {
  return sessionEnvelopeSchema.parse(response.body).data;
}

export async function registerUser(app: HttpApp, email = uniqueEmail()): Promise<RegisteredUser> {
  const response = await post(app, '/auth/register').send({
    email,
    password: PASSWORD,
    displayName: 'Alex',
  });
  if (response.status !== 201) {
    throw new Error(`Registration failed with ${String(response.status)}`);
  }
  return { email, session: sessionFrom(response), refreshToken: refreshTokenFrom(response) };
}

export async function refresh(app: HttpApp, token: string): Promise<Response> {
  return withRefreshCookie(post(app, '/auth/refresh'), token);
}
