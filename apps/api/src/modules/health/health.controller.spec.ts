import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { apiFailureSchema, apiSuccessSchema, healthResponseSchema } from '@pawmap/shared-types';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { configureApp } from '../../app.setup.js';
import { DatabaseProbe } from '../../infra/db/database.probe.js';
import { RedisProbe } from '../../infra/redis/redis.probe.js';
import { HealthController } from './health.controller.js';
import { ReadinessService, readinessProbesProvider } from './readiness.service.js';

type App = Parameters<typeof request>[0];

/** A probe whose health the test flips; the real ones are covered by the integration tests. */
class FakeProbe {
  healthy = true;

  constructor(readonly name: string) {}

  ping(): Promise<void> {
    return this.healthy ? Promise.resolve() : Promise.reject(new Error(`${this.name} is down`));
  }
}

const healthEnvelopeSchema = apiSuccessSchema(healthResponseSchema);

describe('HealthController', () => {
  let app: INestApplication<App>;
  const database = new FakeProbe('postgres');
  const redis = new FakeProbe('redis');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        ReadinessService,
        readinessProbesProvider,
        { provide: DatabaseProbe, useValue: database },
        { provide: RedisProbe, useValue: redis },
      ],
    }).compile();
    app = configureApp(moduleRef.createNestApplication<INestApplication<App>>({ logger: false }));
    await app.init();
  });

  beforeEach(() => {
    database.healthy = true;
    redis.healthy = true;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/v1/health (liveness)', () => {
    it('responds 200 with the shared health contract', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health');

      expect(response.status).toBe(200);
      expect(healthEnvelopeSchema.parse(response.body).data).toEqual({ status: 'ok' });
    });

    it('stays up while a dependency is down, so Fly does not restart a healthy process', async () => {
      redis.healthy = false;

      const response = await request(app.getHttpServer()).get('/api/v1/health');

      expect(response.status).toBe(200);
    });
  });

  describe('GET /api/v1/health/ready (readiness)', () => {
    it('responds 200 when Postgres and Redis answer', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready');

      expect(response.status).toBe(200);
      expect(healthEnvelopeSchema.parse(response.body).data).toEqual({ status: 'ok' });
    });

    it.each(['postgres', 'redis'] as const)(
      'responds 503 SERVICE_UNAVAILABLE when %s is down',
      async (name) => {
        (name === 'postgres' ? database : redis).healthy = false;

        const response = await request(app.getHttpServer()).get('/api/v1/health/ready');

        expect(response.status).toBe(503);
        expect(apiFailureSchema.parse(response.body).error.code).toBe('SERVICE_UNAVAILABLE');
      },
    );

    it('does not reveal which dependency is down', async () => {
      database.healthy = false;

      const response = await request(app.getHttpServer()).get('/api/v1/health/ready');

      expect(JSON.stringify(response.body)).not.toContain('postgres');
    });
  });
});
