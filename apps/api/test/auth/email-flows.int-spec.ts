import { randomUUID } from 'node:crypto';

import { apiFailureSchema } from '@pawmap/shared-types';
import { type Response } from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';

import {
  PASSWORD,
  post,
  refresh,
  registerUser,
  sessionFrom,
  uniqueEmail,
  uniqueIp,
} from '../support/auth-client.js';
import { EmailQueueReader, tokenFromLink } from '../support/email-queue.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp, TEST_WEB_ORIGIN } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const NEW_PASSWORD = 'a brand new passphrase';
const GENERIC_TOKEN_ERROR = {
  code: 'INVALID_TOKEN',
  message: 'This link is invalid or has expired. Request a new one.',
};
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const TIMING_SAMPLES = 5;
/** Generous: CI machines are noisy, while a database lookup and insert would show as a shift. */
const TIMING_TOLERANCE_MS = 40;

function failure(response: Response): { code: string; message: string } {
  return apiFailureSchema.parse(response.body).error;
}

/** Headers that legitimately differ between any two responses. */
const VOLATILE_HEADERS = new Set(['date', 'x-request-id']);

function stableHeaders(response: Response): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(response.headers).filter(([name]) => !VOLATILE_HEADERS.has(name)),
  );
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

describe('email verification and password reset over REST', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;
  let emails: EmailQueueReader | undefined;

  const http = (): HttpApp => started(app, 'app');
  const queue = (): EmailQueueReader => started(emails, 'email queue reader');

  beforeAll(async () => {
    const queuePrefix = `test-${randomUUID()}`;
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({
      databaseUrl: database.url,
      redisUrl: inject('redisUrl'),
      queuePrefix,
    });
    emails = new EmailQueueReader(inject('redisUrl'), queuePrefix);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await emails?.close();
    await app?.close();
    await database?.drop();
  });

  async function verificationToken(email: string): Promise<string> {
    return tokenFromLink((await queue().waitForEmail(email, 'email.verify')).data.url);
  }

  async function resetToken(email: string): Promise<string> {
    expect((await post(http(), '/auth/password/forgot').send({ email })).status).toBe(202);
    return tokenFromLink((await queue().waitForEmail(email, 'email.password-reset')).data.url);
  }

  function login(email: string, password: string): Promise<Response> {
    return post(http(), '/auth/login').send({ email, password });
  }

  describe('verification', () => {
    it('emails a link to the configured web origin on registration, with the token in the fragment', async () => {
      const { email } = await registerUser(http());

      const sent = await queue().waitForEmail(email, 'email.verify');

      const link = new URL(String(sent.data.url));
      expect(link.origin).toBe(TEST_WEB_ORIGIN);
      expect(link.pathname).toBe('/verify-email');
      expect(link.search).toBe('');
      expect(Object.keys(sent.data).sort()).toEqual(['displayName', 'emailTokenId', 'to', 'url']);
      expect(sent.data).toMatchObject({ to: email, displayName: 'Alex' });
      expect(sent.id).toBe(`email.verify.${String(sent.data.emailTokenId)}`);
    });

    it('ignores a forged Host and X-Forwarded-Host when building the link', async () => {
      const email = uniqueEmail();

      await post(http(), '/auth/register')
        .set('Host', 'evil.example')
        .set('X-Forwarded-Host', 'evil.example')
        .send({ email, password: PASSWORD, displayName: 'Alex' });

      const sent = await queue().waitForEmail(email, 'email.verify');
      expect(new URL(String(sent.data.url)).origin).toBe(TEST_WEB_ORIGIN);
    });

    it('verifies the address; the next refresh carries ev: true', async () => {
      const user = await registerUser(http());

      const response = await post(http(), '/auth/verify-email').send({
        token: await verificationToken(user.email),
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ success: true, data: null });
      const refreshed = sessionFrom(await refresh(http(), user.refreshToken));
      expect(refreshed.user.emailVerified).toBe(true);
    });

    it('returns no session, so an emailed link never signs anyone in', async () => {
      const user = await registerUser(http());

      const response = await post(http(), '/auth/verify-email').send({
        token: await verificationToken(user.email),
      });

      expect(response.headers['set-cookie']).toBeUndefined();
      expect(JSON.stringify(response.body)).not.toContain('accessToken');
    });

    it('refuses a second use with the generic error', async () => {
      const user = await registerUser(http());
      const token = await verificationToken(user.email);
      await post(http(), '/auth/verify-email').send({ token });

      const reused = await post(http(), '/auth/verify-email').send({ token });

      expect(reused.status).toBe(400);
      expect(failure(reused)).toEqual(GENERIC_TOKEN_ERROR);
    });

    it('refuses an expired link with the same generic error', async () => {
      const user = await registerUser(http());
      const token = await verificationToken(user.email);
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * HOUR_MS + MINUTE_MS });

      const response = await post(http(), '/auth/verify-email').send({ token });

      expect(failure(response)).toEqual(GENERIC_TOKEN_ERROR);
    });

    it('refuses a tampered secret with the same generic error and leaves the real link usable', async () => {
      const user = await registerUser(http());
      const token = await verificationToken(user.email);
      const [id = ''] = token.split('.');

      const tampered = await post(http(), '/auth/verify-email').send({
        token: `${id}.${'A'.repeat(43)}`,
      });

      expect(failure(tampered)).toEqual(GENERIC_TOKEN_ERROR);
      expect((await post(http(), '/auth/verify-email').send({ token })).status).toBe(200);
    });

    it('lets exactly one of two concurrent uses of a link through', async () => {
      const user = await registerUser(http());
      const token = await verificationToken(user.email);

      const statuses = await Promise.all([
        post(http(), '/auth/verify-email').send({ token }),
        post(http(), '/auth/verify-email').send({ token }),
      ]).then((responses) => responses.map((response) => response.status).sort());

      expect(statuses).toEqual([200, 400]);
    });

    it('answers BAD_USER_INPUT for a body that is not a token at all', async () => {
      const response = await post(http(), '/auth/verify-email').send({ token: 'nope' });

      expect(response.status).toBe(400);
      expect(failure(response).code).toBe('BAD_USER_INPUT');
    });
  });

  describe('resend', () => {
    function resend(accessToken?: string): ReturnType<typeof post> {
      const request = post(http(), '/auth/verify-email/resend');
      return accessToken === undefined
        ? request
        : request.set('Authorization', `Bearer ${accessToken}`);
    }

    it('requires a signed-in user', async () => {
      expect((await resend()).status).toBe(401);
    });

    it('sends a new link and kills the previous one', async () => {
      const user = await registerUser(http());
      const first = await verificationToken(user.email);

      expect((await resend(user.session.accessToken)).status).toBe(202);

      const all = await queue().emailsTo(user.email, 'email.verify');
      expect(all).toHaveLength(2);
      const second = tokenFromLink(all.at(-1)?.data.url);
      expect(second).not.toBe(first);
      expect(failure(await post(http(), '/auth/verify-email').send({ token: first }))).toEqual(
        GENERIC_TOKEN_ERROR,
      );
      expect((await post(http(), '/auth/verify-email').send({ token: second })).status).toBe(200);
    });

    it('waits 60 seconds between two resends of one account, from any address', async () => {
      const user = await registerUser(http());
      await resend(user.session.accessToken);

      const again = await post(http(), '/auth/verify-email/resend', uniqueIp()).set(
        'Authorization',
        `Bearer ${user.session.accessToken}`,
      );

      expect(again.status).toBe(429);
      expect(failure(again).code).toBe('RATE_LIMITED');
    });

    it('limits resends per client address across accounts', async () => {
      const ip = uniqueIp();
      const users = await Promise.all(Array.from({ length: 11 }, () => registerUser(http())));

      const statuses: number[] = [];
      for (const user of users) {
        const response = await post(http(), '/auth/verify-email/resend', ip).set(
          'Authorization',
          `Bearer ${user.session.accessToken}`,
        );
        statuses.push(response.status);
      }

      expect(statuses.slice(0, 10).every((status) => status === 202)).toBe(true);
      expect(statuses[10]).toBe(429);
    });

    it('sends nothing to an address that is already verified', async () => {
      const user = await registerUser(http());
      await post(http(), '/auth/verify-email').send({ token: await verificationToken(user.email) });

      expect((await resend(user.session.accessToken)).status).toBe(202);

      expect(await queue().emailsTo(user.email, 'email.verify')).toHaveLength(1);
    });
  });

  describe('forgot password (no account enumeration)', () => {
    it('answers an unknown and a registered address identically', async () => {
      const { email } = await registerUser(http());

      const known = await post(http(), '/auth/password/forgot').send({ email });
      const unknown = await post(http(), '/auth/password/forgot').send({ email: uniqueEmail() });

      expect(known.status).toBe(202);
      expect(unknown.status).toBe(known.status);
      expect(unknown.body).toEqual(known.body);
      expect(stableHeaders(unknown)).toEqual(stableHeaders(known));
    });

    it('spends the same time in the HTTP request either way, because the request only queues work', async () => {
      const registered = await Promise.all(
        Array.from({ length: TIMING_SAMPLES }, () => registerUser(http())),
      );
      const timings = { known: [] as number[], unknown: [] as number[] };

      for (const user of registered) {
        for (const [kind, email] of [
          ['known', user.email],
          ['unknown', uniqueEmail()],
        ] as const) {
          const startedAt = performance.now();
          await post(http(), '/auth/password/forgot').send({ email });
          timings[kind].push(performance.now() - startedAt);
        }
      }

      expect(Math.abs(median(timings.known) - median(timings.unknown))).toBeLessThan(
        TIMING_TOLERANCE_MS,
      );
    });

    it('emails a reset link only to a registered address', async () => {
      const { email } = await registerUser(http());
      const stranger = uniqueEmail();

      await post(http(), '/auth/password/forgot').send({ email: stranger });
      await post(http(), '/auth/password/forgot').send({ email });

      const sent = await queue().waitForEmail(email, 'email.password-reset');
      expect(new URL(String(sent.data.url)).origin).toBe(TEST_WEB_ORIGIN);
      expect(new URL(String(sent.data.url)).pathname).toBe('/reset-password');
      expect(await queue().emailsTo(stranger)).toEqual([]);
    });

    it('never emails a demo account', async () => {
      const { email, session } = await registerUser(http());
      await http()
        .get(DataSource)
        .query('UPDATE users SET is_demo = true WHERE id = $1', [session.user.id]);
      const control = await registerUser(http());

      await post(http(), '/auth/password/forgot').send({ email });
      await post(http(), '/auth/password/forgot').send({ email: control.email });

      // The control's email shows the requests were processed; the demo one got nothing.
      await queue().waitForEmail(control.email, 'email.password-reset');
      expect(await queue().emailsTo(email, 'email.password-reset')).toEqual([]);
    });

    it('limits requests per address named, across client addresses', async () => {
      const email = uniqueEmail();

      const statuses: number[] = [];
      for (let attempt = 0; attempt < 4; attempt += 1) {
        statuses.push((await post(http(), '/auth/password/forgot').send({ email })).status);
      }

      expect(statuses).toEqual([202, 202, 202, 429]);
    });

    it('limits requests per real client address (F5), across emails', async () => {
      const ip = uniqueIp();

      const statuses: number[] = [];
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const response = await post(http(), '/auth/password/forgot', ip).send({
          email: uniqueEmail(),
        });
        statuses.push(response.status);
      }

      expect(statuses).toEqual([202, 202, 202, 202, 202, 429]);
    });
  });

  describe('reset password', () => {
    it('sets the new password and logs out every session', async () => {
      const user = await registerUser(http());
      const other = await login(user.email, PASSWORD);
      const otherRefresh = String(other.headers['set-cookie']).split(';')[0]?.split('=')[1] ?? '';
      const token = await resetToken(user.email);

      const response = await post(http(), '/auth/password/reset').send({
        token,
        newPassword: NEW_PASSWORD,
      });

      expect(response.status).toBe(200);
      expect((await refresh(http(), user.refreshToken)).status).toBe(401);
      expect((await refresh(http(), decodeURIComponent(otherRefresh))).status).toBe(401);
      expect((await login(user.email, PASSWORD)).status).toBe(401);
      const fresh = await login(user.email, NEW_PASSWORD);
      expect(fresh.status).toBe(200);
      expect(sessionFrom(fresh).user.emailVerified).toBe(true);
    });

    it('kills every other outstanding reset link of the account', async () => {
      const user = await registerUser(http());
      const first = await resetToken(user.email);
      await post(http(), '/auth/password/forgot').send({ email: user.email });
      const resets = await waitForResets(user.email, 2);
      const second = tokenFromLink(resets.at(-1)?.data.url);

      await post(http(), '/auth/password/reset').send({ token: second, newPassword: NEW_PASSWORD });

      for (const token of [first, second]) {
        const response = await post(http(), '/auth/password/reset').send({
          token,
          newPassword: 'yet another passphrase',
        });
        expect(failure(response)).toEqual(GENERIC_TOKEN_ERROR);
      }
    });

    it('refuses an expired link with the generic error and changes nothing', async () => {
      const user = await registerUser(http());
      const token = await resetToken(user.email);
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * MINUTE_MS });

      const response = await post(http(), '/auth/password/reset').send({
        token,
        newPassword: NEW_PASSWORD,
      });

      vi.useRealTimers();
      expect(failure(response)).toEqual(GENERIC_TOKEN_ERROR);
      expect((await login(user.email, PASSWORD)).status).toBe(200);
    });

    it('refuses a verification link used as a reset link', async () => {
      const user = await registerUser(http());

      const response = await post(http(), '/auth/password/reset').send({
        token: await verificationToken(user.email),
        newPassword: NEW_PASSWORD,
      });

      expect(failure(response)).toEqual(GENERIC_TOKEN_ERROR);
    });

    it('tells the owner their password changed', async () => {
      const user = await registerUser(http());
      const token = await resetToken(user.email);

      await post(http(), '/auth/password/reset').send({ token, newPassword: NEW_PASSWORD });

      const sent = await queue().waitForEmail(user.email, 'email.password-changed');
      expect(sent.data).toEqual({ userId: user.session.user.id, to: user.email });
    });

    it('validates the new password with the registration rules', async () => {
      const user = await registerUser(http());
      const token = await resetToken(user.email);

      const response = await post(http(), '/auth/password/reset').send({
        token,
        newPassword: 'short',
      });

      expect(failure(response).code).toBe('BAD_USER_INPUT');
    });
  });

  describe('documentation', () => {
    it('lists every email route in the OpenAPI document', async () => {
      const { default: request } = await import('supertest');
      const doc = await request(http().getHttpServer()).get('/api/docs-json');

      expect(Object.keys((doc.body as { paths: object }).paths)).toEqual(
        expect.arrayContaining([
          '/api/v1/auth/verify-email',
          '/api/v1/auth/verify-email/resend',
          '/api/v1/auth/password/forgot',
          '/api/v1/auth/password/reset',
        ]),
      );
    });
  });

  async function waitForResets(email: string, count: number) {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const resets = await queue().emailsTo(email, 'email.password-reset');
      if (resets.length >= count) {
        return resets;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Fewer than ${String(count)} reset emails to ${email}`);
  }
});
