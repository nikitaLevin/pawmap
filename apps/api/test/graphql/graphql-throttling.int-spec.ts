import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { uniqueIp as publicIp } from '../support/auth-client.js';
import { errorCodes, graphql, graphqlRequest } from '../support/graphql-client.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

/** The per-IP `default` throttler: 100 calls a minute (throttling.module.ts). */
const IP_LIMIT_PER_MINUTE = 100;
/** Production header shapes over Flycast; see test/throttling/client-ip.int-spec.ts. */
const WEB_MACHINE_ADDRESS = 'fdaa:e5:6bf0:a7b:263:c304:1ab6:2';
const FLY_PROXY_6PN_ADDRESS = 'fdaa:e5:6bf0:0:1::2';

function viaWeb(browser: string): Readonly<Record<string, string>> {
  return {
    'Fly-Client-IP': WEB_MACHINE_ADDRESS,
    'X-Forwarded-For': `${browser}, ${WEB_MACHINE_ADDRESS}, ${FLY_PROXY_6PN_ADDRESS}`,
  };
}

/** `me` without a token: the throttler counts it before the auth guard refuses it. */
const ME = { query: '{ me { id } }' };

/**
 * F5 on GraphQL: `GqlThrottlerGuard` keys GraphQL calls on the same `clientIp` as REST, so
 * browsers behind the web rewrite get their own buckets and a client cannot pick one.
 */
describe('per-IP rate limits on /graphql', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  async function remaining(headers: Readonly<Record<string, string>>): Promise<number> {
    const response = await graphqlRequest(http(), { ...ME, headers }).send(ME);
    return Number(response.headers['x-ratelimit-remaining']);
  }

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

    for (let call = 0; call < IP_LIMIT_PER_MINUTE; call += 1) {
      await graphql(http(), { ...ME, headers: first });
    }
    const firstOverLimit = await graphql(http(), { ...ME, headers: first });
    const secondFirstCall = await graphql(http(), { ...ME, headers: second });

    expect(errorCodes(firstOverLimit)).toEqual(['RATE_LIMITED']);
    expect(errorCodes(secondFirstCall)).toEqual(['UNAUTHENTICATED']);
  });

  it('counts a browser’s calls in its own bucket, visible in the rate-limit headers', async () => {
    const browser = viaWeb(publicIp());

    const first = await remaining(browser);
    const second = await remaining(browser);

    expect(first).toBe(IP_LIMIT_PER_MINUTE - 1);
    expect(second).toBe(IP_LIMIT_PER_MINUTE - 2);
  });

  it('keys a direct public request on Fly-Client-IP and ignores a spoofed X-Forwarded-For', async () => {
    const edge = publicIp();

    const first = await remaining({ 'Fly-Client-IP': edge, 'X-Forwarded-For': publicIp() });
    const second = await remaining({ 'Fly-Client-IP': edge, 'X-Forwarded-For': publicIp() });

    expect(second).toBe(first - 1);
  });
});
