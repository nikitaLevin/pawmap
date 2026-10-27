import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type INestApplicationContext } from '@nestjs/common';

import { HealthServer } from './health/health-server.js';
import { createWorker } from './worker.js';
import { WorkerModule } from './worker.module.js';

describe('createWorker', () => {
  let worker: INestApplicationContext | undefined;

  beforeEach(() => {
    // Any free port, so the test never collides with a running worker.
    vi.stubEnv('HEALTH_PORT', '0');
  });

  afterEach(async () => {
    await worker?.close();
    worker = undefined;
    vi.unstubAllEnvs();
  });

  it('boots a standalone application context without an HTTP server', async () => {
    worker = await createWorker({ logger: false });

    expect(worker.get(WorkerModule)).toBeInstanceOf(WorkerModule);
    expect('getHttpServer' in worker).toBe(false);
  });

  it('serves the health check once booted', async () => {
    worker = await createWorker({ logger: false });
    const port = worker.get(HealthServer).port();

    const response = await fetch(`http://127.0.0.1:${String(port)}/health`);

    expect(response.status).toBe(200);
  });

  it('refuses to boot with an invalid environment', async () => {
    vi.stubEnv('HEALTH_PORT', 'not-a-port');

    await expect(createWorker({ logger: false, abortOnError: false })).rejects.toThrow(
      /HEALTH_PORT/,
    );
  });
});
