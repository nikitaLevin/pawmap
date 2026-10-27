import { afterEach, describe, expect, it } from 'vitest';
import { type INestApplicationContext } from '@nestjs/common';

import { createWorker } from './worker.js';
import { WorkerModule } from './worker.module.js';

describe('createWorker', () => {
  let worker: INestApplicationContext | undefined;

  afterEach(async () => {
    await worker?.close();
    worker = undefined;
  });

  it('boots a standalone application context without an HTTP server', async () => {
    worker = await createWorker({ logger: false });

    expect(worker.get(WorkerModule)).toBeInstanceOf(WorkerModule);
    expect('getHttpServer' in worker).toBe(false);
  });
});
