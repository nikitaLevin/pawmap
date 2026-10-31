import { randomBytes } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

/** `POST /auth/refresh` allows 30 requests per address per minute (auth.controller.ts). */
const REFRESH_LIMIT = 30;
/** A Flycast hop from the web app: Fly's proxy names the web machine, not the browser. */
const WEB_MACHINE_ADDRESS = 'fdaa:0:1:a7b:1::2';

/** A fresh public address (IPv6 documentation range), so each test owns its bucket. */
function publicIp(): string {
  const groups = randomBytes(12).toString('hex').match(/.{4}/g) ?? [];
  return `2001:db8:${groups.slice(0, 6).join(':')}`;
}

function refresh(app: HttpApp, headers: Readonly<Record<string, string>>): request.Test {
  return request(app.getHttpServer()).post('/api/v1/auth/refresh').set(headers);
}

/** Sends `count` refreshes one after another and returns the last status. */
async function exhaust(
  app: HttpApp,
  headers: () => Readonly<Record<string, string>>,
  count: number,
): Promise<number> {
  let status = 0;
  for (let i = 0; i < count; i += 1) {
    status = (await refresh(app, headers())).status;
  }
  return status;
}

/**
 * F5 (PLAN §9.1): per-IP limits must see the browser's address through the web rewrite. The
 * API trusts `X-Forwarded-For` only from Fly's private network; in these tests the loopback
 * peer stands in for it (`behindWeb`), and the default app treats loopback as public traffic.
 */
describe('client address for per-IP rate limits', () => {
  let database: TestDatabase | undefined;
  let behindWeb: HttpApp | undefined;
  let publicFacing: HttpApp | undefined;

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    const options = { databaseUrl: database.url, redisUrl: inject('redisUrl') };
    behindWeb = await createTestApp({ ...options, trustedProxies: ['loopback'] });
    publicFacing = await createTestApp(options);
  });

  afterAll(async () => {
    await behindWeb?.close();
    await publicFacing?.close();
    await database?.drop();
  });

  it('gives two browsers behind the web proxy separate buckets', async () => {
    const app = started(behindWeb, 'behindWeb');
    const first = { 'Fly-Client-IP': WEB_MACHINE_ADDRESS, 'X-Forwarded-For': publicIp() };
    const second = { 'Fly-Client-IP': WEB_MACHINE_ADDRESS, 'X-Forwarded-For': publicIp() };

    const firstLast = await exhaust(app, () => first, REFRESH_LIMIT + 1);
    const secondFirst = (await refresh(app, second)).status;

    expect(firstLast).toBe(429);
    expect(secondFirst).toBe(401);
  });

  it('ignores a spoofed X-Forwarded-For on public traffic and keys on Fly-Client-IP', async () => {
    const app = started(publicFacing, 'publicFacing');
    const edgeAddress = publicIp();

    const last = await exhaust(
      app,
      () => ({ 'Fly-Client-IP': edgeAddress, 'X-Forwarded-For': publicIp() }),
      REFRESH_LIMIT + 1,
    );

    expect(last).toBe(429);
  });

  it('ignores a spoofed X-Forwarded-For from an untrusted peer without Fly-Client-IP', async () => {
    const app = started(publicFacing, 'publicFacing');

    const first = await refresh(app, { 'X-Forwarded-For': publicIp() });
    const second = await refresh(app, { 'X-Forwarded-For': publicIp() });

    // Both count against the peer's own bucket, whatever address the header claims.
    expect(Number(second.headers['x-ratelimit-remaining'])).toBeLessThan(
      Number(first.headers['x-ratelimit-remaining']),
    );
  });
});
