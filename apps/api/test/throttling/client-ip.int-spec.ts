import request from 'supertest';
import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';

import { uniqueIp as publicIp } from '../support/auth-client.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

/** `POST /auth/refresh` allows 30 requests per address per minute (auth.controller.ts). */
const REFRESH_LIMIT = 30;
/**
 * Header shapes seen in production (2026-10-31). Over Flycast, Fly's proxy sets Fly-Client-IP to
 * the calling web machine and appends it and its own 6PN address to the web's X-Forwarded-For.
 * Every request's TCP peer is Fly's proxy on a 172.16.x.x address, for edge and Flycast alike.
 */
const WEB_MACHINE_ADDRESS = 'fdaa:e5:6bf0:a7b:263:c304:1ab6:2';
const FLY_PROXY_6PN_ADDRESS = 'fdaa:e5:6bf0:0:1::2';
/** The app's shared IPv4, which Fly's edge appends to X-Forwarded-For on public requests. */
const APP_SHARED_IPV4 = '66.241.125.77';

function viaWeb(browser: string): Readonly<Record<string, string>> {
  return {
    'Fly-Client-IP': WEB_MACHINE_ADDRESS,
    'X-Forwarded-For': `${browser}, ${WEB_MACHINE_ADDRESS}, ${FLY_PROXY_6PN_ADDRESS}`,
  };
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

async function remaining(app: HttpApp, headers: Readonly<Record<string, string>>): Promise<number> {
  return Number((await refresh(app, headers)).headers['x-ratelimit-remaining']);
}

/**
 * F5 (PLAN §9.1): per-IP limits must see the browser's address through the web rewrite, and a
 * public client must not be able to choose its own bucket.
 */
describe('client address for per-IP rate limits', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({ databaseUrl: database.url, redisUrl: inject('redisUrl') });
  });

  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  it('gives two browsers behind the web rewrite separate buckets', async () => {
    const first = viaWeb(publicIp());
    const second = viaWeb(publicIp());

    const firstLast = await exhaust(http(), () => first, REFRESH_LIMIT + 1);
    const secondFirst = (await refresh(http(), second)).status;

    expect(firstLast).toBe(429);
    expect(secondFirst).toBe(401);
  });

  it('keys a direct public request on Fly-Client-IP and ignores a spoofed X-Forwarded-For', async () => {
    const edgeAddress = publicIp();

    const last = await exhaust(
      http(),
      () => ({
        'Fly-Client-IP': edgeAddress,
        'X-Forwarded-For': `${publicIp()}, ${edgeAddress}, ${APP_SHARED_IPV4}`,
      }),
      REFRESH_LIMIT + 1,
    );

    expect(last).toBe(429);
  });

  it('ignores X-Forwarded-For when Fly-Client-IP is internal but not Fly’s private network', async () => {
    const first = await remaining(http(), {
      'Fly-Client-IP': '172.16.0.9',
      'X-Forwarded-For': publicIp(),
    });
    const second = await remaining(http(), {
      'Fly-Client-IP': '172.16.0.9',
      'X-Forwarded-For': publicIp(),
    });

    // Both count against the peer's own bucket, whatever address the header claims.
    expect(second).toBeLessThan(first);
  });

  it('ignores X-Forwarded-For without Fly-Client-IP (not behind Fly at all)', async () => {
    const first = await remaining(http(), { 'X-Forwarded-For': publicIp() });
    const second = await remaining(http(), { 'X-Forwarded-For': publicIp() });

    expect(second).toBeLessThan(first);
  });
});

describe('warning when the client address falls back to the peer behind Fly', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({
      databaseUrl: database.url,
      redisUrl: inject('redisUrl'),
      flyAppName: 'pawmap-api',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  it('logs a warning naming the path when no usable address arrives', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    await refresh(started(app, 'app'), {});

    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ path: '/api/v1/auth/refresh' }));
  });

  it('stays quiet when the web app forwarded the browser address', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    await refresh(started(app, 'app'), viaWeb(publicIp()));

    expect(warn).not.toHaveBeenCalled();
  });
});
