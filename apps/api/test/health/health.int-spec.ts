import { apiFailureSchema, apiSuccessSchema, healthResponseSchema } from '@pawmap/shared-types';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { REDIS_IMAGE } from '../support/images.js';
import { started } from '../support/started.js';
import { createTestApp, type HttpApp } from '../support/test-app.js';
import { createTestDatabase, type TestDatabase } from '../support/test-database.js';

const healthEnvelopeSchema = apiSuccessSchema(healthResponseSchema);

describe('health endpoints against real Postgres and Redis', () => {
  let database: TestDatabase | undefined;
  let app: HttpApp | undefined;

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    app = await createTestApp({ databaseUrl: database.url, redisUrl: inject('redisUrl') });
  });

  // F3: clean up only what was created, so a failing beforeAll reports its own error.
  afterAll(async () => {
    await app?.close();
    await database?.drop();
  });

  it('GET /api/v1/health/ready responds 200 when both dependencies answer', async () => {
    const response = await request(started(app, 'app').getHttpServer()).get('/api/v1/health/ready');

    expect(response.status).toBe(200);
    expect(healthEnvelopeSchema.parse(response.body).data).toEqual({ status: 'ok' });
  });

  it('GET /api/v1/health responds 200', async () => {
    const response = await request(started(app, 'app').getHttpServer()).get('/api/v1/health');

    expect(response.status).toBe(200);
  });

  it('tags responses with a request ID', async () => {
    const response = await request(started(app, 'app').getHttpServer()).get('/api/v1/health');

    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('answers unknown routes with the NOT_FOUND envelope', async () => {
    const response = await request(started(app, 'app').getHttpServer()).get('/api/v1/nope');

    expect(response.status).toBe(404);
    expect(apiFailureSchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });
});

describe('readiness when Redis goes away', () => {
  let database: TestDatabase | undefined;
  let redis: StartedRedisContainer | undefined;
  let app: HttpApp | undefined;

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    redis = await new RedisContainer(REDIS_IMAGE).start();
    app = await createTestApp({ databaseUrl: database.url, redisUrl: redis.getConnectionUrl() });
  });

  afterAll(async () => {
    // Closing with Redis already gone also proves shutdown does not hang on QUIT.
    await app?.close();
    await database?.drop();
  });

  it('GET /api/v1/health/ready turns 503 SERVICE_UNAVAILABLE while liveness stays 200', async () => {
    await started(redis, 'redis').stop();

    const ready = await request(started(app, 'app').getHttpServer()).get('/api/v1/health/ready');
    const live = await request(started(app, 'app').getHttpServer()).get('/api/v1/health');

    expect(ready.status).toBe(503);
    expect(apiFailureSchema.parse(ready.body).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(live.status).toBe(200);
  });
});
