import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorker } from './worker.js';

// Booting connects to Redis, so the boot and health tests live in test/worker.int-spec.ts.
describe('createWorker', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses to boot with an invalid environment, before connecting anywhere', async () => {
    vi.stubEnv('HEALTH_PORT', 'not-a-port');

    await expect(createWorker({ logger: false, abortOnError: false })).rejects.toThrow(
      /HEALTH_PORT/,
    );
  });
});
