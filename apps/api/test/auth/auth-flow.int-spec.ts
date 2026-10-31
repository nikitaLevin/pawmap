import { createHash, createHmac, generateKeyPairSync } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { apiFailureSchema, apiSuccessSchema } from '@pawmap/shared-types';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { z } from 'zod';

import {
  PASSWORD,
  post,
  ProtectedTestController,
  refresh,
  refreshSetCookie,
  refreshTokenFrom,
  registerUser,
  sessionFrom,
  uniqueEmail,
  uniqueIp,
  withRefreshCookie,
} from '../support/auth-client.js';
import { deriveJwtKeys } from '../../src/modules/auth/jwt-keys.js';
import { travelPastRefreshGrace } from '../support/clock.js';
import { testJwtPrivateKey } from '../support/jwt-keys.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const principalSchema = apiSuccessSchema(
  z.object({ userId: z.uuid(), emailVerified: z.boolean() }),
);

function errorCode(body: unknown): string {
  return apiFailureSchema.parse(body).error.code;
}

describe('auth over REST against real Postgres and Redis', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  function whoAmI(accessToken: string): request.Test {
    return request(http().getHttpServer())
      .get('/api/v1/test/protected')
      .set('Authorization', `Bearer ${accessToken}`);
  }

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({
      databaseUrl: database.url,
      redisUrl: inject('redisUrl'),
      controllers: [ProtectedTestController],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // F3: clean up only what was created, so a failing beforeAll reports its own error.
  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  describe('POST /auth/register', () => {
    it('responds 201 with an unverified user session', async () => {
      const email = uniqueEmail();

      const response = await post(http(), '/auth/register').send({
        email,
        password: PASSWORD,
        displayName: 'Alex',
      });

      expect(response.status).toBe(201);
      expect(sessionFrom(response)).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
        user: { email, displayName: 'Alex', emailVerified: false, role: 'user' },
      });
    });

    it('sets the refresh cookie httpOnly, Secure, SameSite=Strict on /api/v1/auth only', async () => {
      const response = await post(http(), '/auth/register').send({
        email: uniqueEmail(),
        password: PASSWORD,
        displayName: 'Alex',
      });

      const cookie = refreshSetCookie(response) ?? '';
      expect(cookie).toMatch(/; HttpOnly/);
      expect(cookie).toMatch(/; Secure/);
      expect(cookie).toMatch(/; SameSite=Strict/);
      expect(cookie).toMatch(/; Path=\/api\/v1\/auth(;|$)/);
      expect(cookie).toMatch(/; Expires=/);
    });

    it('never returns the refresh token in the body', async () => {
      const response = await post(http(), '/auth/register').send({
        email: uniqueEmail(),
        password: PASSWORD,
        displayName: 'Alex',
      });

      expect(JSON.stringify(response.body)).not.toContain(refreshTokenFrom(response));
    });

    it('stores an argon2id hash and only the SHA-256 of the refresh token', async () => {
      const { email, refreshToken } = await registerUser(http());
      const dataSource = http().get(DataSource);

      const [user] = await dataSource.query<{ id: string; password_hash: string }[]>(
        'SELECT id, password_hash FROM users WHERE email = $1',
        [email],
      );
      const tokens = await dataSource.query<{ token_hash: string }[]>(
        'SELECT token_hash FROM refresh_tokens WHERE user_id = $1',
        [user?.id],
      );

      expect(user?.password_hash).toMatch(/^\$argon2id\$/);
      expect(tokens).toEqual([
        { token_hash: createHash('sha256').update(refreshToken).digest('hex') },
      ]);
    });

    it('answers 409 CONFLICT for an email that is taken, whatever its case', async () => {
      const { email } = await registerUser(http());

      const response = await post(http(), '/auth/register').send({
        email: email.toUpperCase(),
        password: PASSWORD,
        displayName: 'Alex',
      });

      expect(response.status).toBe(409);
      expect(errorCode(response.body)).toBe('CONFLICT');
    });

    it('answers 400 BAD_USER_INPUT for an invalid body', async () => {
      const response = await post(http(), '/auth/register').send({
        email: 'not-an-email',
        password: 'short',
      });

      expect(response.status).toBe(400);
      expect(errorCode(response.body)).toBe('BAD_USER_INPUT');
    });
  });

  describe('access token', () => {
    it('authenticates a protected route as the registered user', async () => {
      const { session } = await registerUser(http());

      const response = await whoAmI(session.accessToken);

      expect(response.status).toBe(200);
      expect(principalSchema.parse(response.body).data).toEqual({
        userId: session.user.id,
        emailVerified: false,
      });
    });

    it('answers 401 UNAUTHENTICATED without a token', async () => {
      const response = await request(http().getHttpServer()).get('/api/v1/test/protected');

      expect(response.status).toBe(401);
      expect(errorCode(response.body)).toBe('UNAUTHENTICATED');
    });

    it('rejects a token signed with another key', async () => {
      const { session } = await registerUser(http());
      const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const forged = new JwtService().sign(
        { sub: session.user.id, ev: true },
        { privateKey, algorithm: 'RS256', expiresIn: 900 },
      );

      const response = await whoAmI(forged);

      expect(response.status).toBe(401);
    });

    it('rejects an HS256 token keyed with the public key (algorithm confusion)', async () => {
      const { session } = await registerUser(http());
      const publicKey = deriveJwtKeys(testJwtPrivateKey()).publicKey;
      const encode = (part: object): string =>
        Buffer.from(JSON.stringify(part)).toString('base64url');
      const now = Math.floor(Date.now() / 1000);
      const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
        sub: session.user.id,
        ev: true,
        iat: now,
        exp: now + 900,
      })}`;
      const signature = createHmac('sha256', publicKey).update(unsigned).digest('base64url');

      const response = await whoAmI(`${unsigned}.${signature}`);

      expect(response.status).toBe(401);
    });

    it('rejects an expired token signed with the right key', async () => {
      const { session } = await registerUser(http());
      const now = Math.floor(Date.now() / 1000);
      const expired = new JwtService().sign(
        { sub: session.user.id, ev: false, iat: now - 1000, exp: now - 100 },
        { privateKey: testJwtPrivateKey(), algorithm: 'RS256' },
      );

      const response = await whoAmI(expired);

      expect(response.status).toBe(401);
    });
  });

  describe('POST /auth/login', () => {
    it('returns a new session and refresh cookie for the right password', async () => {
      const { email, session: registered } = await registerUser(http());

      const response = await post(http(), '/auth/login').send({ email, password: PASSWORD });

      expect(response.status).toBe(200);
      expect(sessionFrom(response).user.id).toBe(registered.user.id);
      expect(refreshTokenFrom(response)).not.toBe('');
    });

    it('accepts the email in any case', async () => {
      const { email } = await registerUser(http());

      const response = await post(http(), '/auth/login').send({
        email: email.toUpperCase(),
        password: PASSWORD,
      });

      expect(response.status).toBe(200);
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const { email } = await registerUser(http());

      const wrongPassword = await post(http(), '/auth/login').send({
        email,
        password: 'nope-nope',
      });
      const unknownEmail = await post(http(), '/auth/login').send({
        email: uniqueEmail(),
        password: PASSWORD,
      });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
      expect(refreshSetCookie(wrongPassword)).toBeUndefined();
    });
  });

  describe('POST /auth/refresh', () => {
    it('rotates: a new access token and a new refresh cookie', async () => {
      const { session, refreshToken } = await registerUser(http());

      const response = await refresh(http(), refreshToken);

      expect(response.status).toBe(200);
      expect(sessionFrom(response).user.id).toBe(session.user.id);
      expect(refreshTokenFrom(response)).not.toBe(refreshToken);
      expect((await whoAmI(sessionFrom(response).accessToken)).status).toBe(200);
    });

    it('answers 401 without a cookie', async () => {
      const response = await post(http(), '/auth/refresh');

      expect(response.status).toBe(401);
      expect(errorCode(response.body)).toBe('UNAUTHENTICATED');
    });

    it('answers 401 for a token that was never issued and clears the cookie', async () => {
      const response = await refresh(http(), 'never-issued');

      expect(response.status).toBe(401);
      expect(refreshSetCookie(response)).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('revokes the whole family when a rotated token is reused after the grace window', async () => {
      const { refreshToken: first } = await registerUser(http());
      const second = refreshTokenFrom(await refresh(http(), first));
      travelPastRefreshGrace();

      const reuse = await refresh(http(), first);
      const afterReuse = await refresh(http(), second);

      expect(reuse.status).toBe(401);
      expect(afterReuse.status).toBe(401);
    });

    it('keeps the user’s other sessions alive when one family is revoked', async () => {
      const { email, refreshToken: phone } = await registerUser(http());
      const laptop = refreshTokenFrom(
        await post(http(), '/auth/login').send({ email, password: PASSWORD }),
      );
      await refresh(http(), phone);

      await refresh(http(), phone);
      const laptopRefresh = await refresh(http(), laptop);

      expect(laptopRefresh.status).toBe(200);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the session and clears the cookie', async () => {
      const { refreshToken } = await registerUser(http());

      const response = await withRefreshCookie(post(http(), '/auth/logout'), refreshToken);
      const afterLogout = await refresh(http(), refreshToken);

      expect(response.status).toBe(200);
      expect(refreshSetCookie(response)).toMatch(/Expires=Thu, 01 Jan 1970/);
      expect(afterLogout.status).toBe(401);
    });

    it('succeeds without a cookie, so a client can always log out', async () => {
      const response = await post(http(), '/auth/logout');

      expect(response.status).toBe(200);
    });
  });

  describe('throttling (Redis storage)', () => {
    it('does not count successful logins against the account', async () => {
      const { email } = await registerUser(http());

      const statuses: number[] = [];
      for (let i = 0; i < 7; i += 1) {
        statuses.push(
          (await post(http(), '/auth/login').send({ email, password: PASSWORD })).status,
        );
      }

      expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200]);
    });

    it('blocks a client after repeated wrong passwords, while the owner can still log in elsewhere', async () => {
      const { email } = await registerUser(http());
      const attacker = uniqueIp();
      for (let i = 0; i < 5; i += 1) {
        await post(http(), '/auth/login', attacker).send({ email, password: 'wrong-password' });
      }

      const blocked = await post(http(), '/auth/login', attacker).send({
        email,
        password: PASSWORD,
      });
      const owner = await post(http(), '/auth/login', uniqueIp()).send({
        email,
        password: PASSWORD,
      });

      expect(blocked.status).toBe(429);
      expect(errorCode(blocked.body)).toBe('RATE_LIMITED');
      expect(owner.status).toBe(200);
    });

    it('limits login attempts per address, across emails, with RATE_LIMITED and Retry-After', async () => {
      const ip = uniqueIp();
      const attempt = (): request.Test =>
        post(http(), '/auth/login', ip).send({ email: uniqueEmail(), password: 'wrong-password' });

      let last = await attempt();
      for (let i = 1; i <= 10; i += 1) {
        last = await attempt();
      }

      expect(last.status).toBe(429);
      expect(errorCode(last.body)).toBe('RATE_LIMITED');
      expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('leaves the health checks unthrottled', async () => {
      const ip = uniqueIp();
      const statuses = new Set<number>();
      for (let i = 0; i < 120; i += 1) {
        const response = await request(http().getHttpServer())
          .get('/api/v1/health')
          .set('Fly-Client-IP', ip);
        statuses.add(response.status);
      }

      expect([...statuses]).toEqual([200]);
    });
  });

  describe('Swagger (outside production)', () => {
    it('documents every auth route at /api/docs-json', async () => {
      const response = await request(http().getHttpServer()).get('/api/docs-json');

      const paths = Object.keys((response.body as { paths: object }).paths);
      expect(paths).toEqual(
        expect.arrayContaining([
          '/api/v1/auth/register',
          '/api/v1/auth/login',
          '/api/v1/auth/refresh',
          '/api/v1/auth/logout',
        ]),
      );
    });

    it('describes the register body from the shared zod schema', async () => {
      const response = await request(http().getHttpServer()).get('/api/docs-json');

      const document = response.body as {
        paths: Record<string, { post: { requestBody: { content: Record<string, unknown> } } }>;
      };
      const body = document.paths['/api/v1/auth/register']?.post.requestBody.content;
      expect(JSON.stringify(body)).toContain('displayName');
    });
  });
});
