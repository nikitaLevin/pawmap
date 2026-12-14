import { GRAPHQL_MAX_DEPTH } from '@pawmap/shared-types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { registerUser, uniqueIp } from '../support/auth-client.js';
import { deepQuery, DeepTestResolver } from '../support/deep-test.resolver.js';
import { errorCodes, graphql, graphqlRequest } from '../support/graphql-client.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const ALIASED_ME_FIELDS = 100;

function aliasedMe(count: number): string {
  const fields = Array.from({ length: count }, (_, index) => `m${String(index)}: me { id }`);
  return `{ ${fields.join(' ')} }`;
}

/** Transport-level GraphQL hardening (PLAN §3.1) against the full app. */
describe('GraphQL hardening over HTTP', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  const http = (): HttpApp => started(app, 'app');

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({
      databaseUrl: database.url,
      redisUrl: inject('redisUrl'),
      providers: [DeepTestResolver],
    });
  });

  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  it('answers the deploy smoke check `{ __typename }` without a token', async () => {
    const response = await graphql(http(), { query: '{ __typename }' });

    expect(response).toEqual({ data: { __typename: 'Query' } });
  });

  it('refuses a GET without a CSRF preflight header (csrfPrevention)', async () => {
    const response = await request(http().getHttpServer())
      .get('/graphql')
      .query({ query: '{ __typename }' })
      .set('Fly-Client-IP', uniqueIp());

    expect(response.status).toBe(400);
  });

  it('refuses a simple text/plain POST, which a cross-site form could send', async () => {
    const response = await request(http().getHttpServer())
      .post('/graphql')
      .set('Fly-Client-IP', uniqueIp())
      .set('Content-Type', 'text/plain')
      .send(JSON.stringify({ query: '{ __typename }' }));

    expect(response.status).toBe(400);
  });

  it('refuses an HTTP batch, so one request cannot carry many operations', async () => {
    const response = await graphqlRequest(http(), { query: '' }).send([
      { query: '{ __typename }' },
      { query: '{ __typename }' },
    ]);

    expect(response.status).toBe(400);
    expect(response.body).not.toHaveProperty('data');
  });

  it(`accepts a query exactly ${String(GRAPHQL_MAX_DEPTH)} levels deep`, async () => {
    const response = await graphql(http(), { query: deepQuery(GRAPHQL_MAX_DEPTH) });

    expect(response.errors).toBeUndefined();
  });

  it('rejects a query one level deeper with BAD_USER_INPUT before executing it', async () => {
    const response = await graphql(http(), { query: deepQuery(GRAPHQL_MAX_DEPTH + 1) });

    expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    expect(response.errors?.[0]?.message).toBe(
      `Query depth ${String(GRAPHQL_MAX_DEPTH + 1)} exceeds the maximum of ${String(GRAPHQL_MAX_DEPTH)}.`,
    );
    expect(response.data).toBeUndefined();
  });

  it(`rejects ${String(ALIASED_ME_FIELDS)} aliased \`me\` fields on complexity, even with a valid token`, async () => {
    const { session } = await registerUser(http());

    const response = await graphql(http(), {
      query: aliasedMe(ALIASED_ME_FIELDS),
      token: session.accessToken,
    });

    expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    expect(response.errors?.[0]?.message).toMatch(
      /^Query complexity \d+ exceeds the maximum of 500\.$/,
    );
    expect(response.data).toBeUndefined();
  });

  it('allows a handful of aliased fields within the budget', async () => {
    const { session } = await registerUser(http());

    const response = await graphql(http(), { query: aliasedMe(3), token: session.accessToken });

    expect(response.errors).toBeUndefined();
  });

  it('refuses a 40-level fragment fan-out at once, before any auth or resolver', async () => {
    const levels = 40;
    const fragments = Array.from({ length: levels }, (_, index) =>
      index === levels - 1
        ? `fragment F${String(index)} on TestNode { level }`
        : `fragment F${String(index)} on TestNode { ...F${String(index + 1)} ...F${String(index + 1)} }`,
    );
    const started = performance.now();

    const response = await graphql(http(), {
      query: `{ testNode { ...F0 } } ${fragments.join(' ')}`,
    });

    expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('refuses a document over the token cap before parsing it fully', async () => {
    const fields = Array.from({ length: 1_000 }, (_, index) => `f${String(index)}: __typename`);

    const response = await graphql(http(), { query: `{ ${fields.join(' ')} }` });

    expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
    expect(response.errors?.[0]?.message).toMatch(/2000 tokens\. Parsing aborted/);
  });

  it('reports a syntax error as BAD_USER_INPUT', async () => {
    const response = await graphql(http(), { query: '{ me { id }' });

    expect(errorCodes(response)).toEqual(['BAD_USER_INPUT']);
  });

  it('never sends a stack trace in an error', async () => {
    const response = await graphql(http(), { query: '{ me { id } }' });

    expect(response.errors?.[0]?.extensions).toEqual({ code: 'UNAUTHENTICATED' });
  });
});
