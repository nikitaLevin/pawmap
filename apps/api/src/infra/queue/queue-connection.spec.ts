import { describe, expect, it } from 'vitest';

import { QUEUE_RETRY_MAX_MS, QueueConnectionLifecycle } from './queue-connection.js';

describe('QueueConnectionLifecycle', () => {
  it('keeps reconnecting while the app runs, never waiting longer than the cap', () => {
    const lifecycle = new QueueConnectionLifecycle();

    const delays = [1, 2, 5, 50].map((attempt) => lifecycle.retryStrategy(attempt));

    for (const delay of delays) {
      expect(delay).toBeGreaterThan(0);
      expect(delay).toBeLessThanOrEqual(QUEUE_RETRY_MAX_MS);
    }
  });

  it('stops reconnecting once shutdown starts, so a QUIT queued for a dead Redis fails fast', () => {
    const lifecycle = new QueueConnectionLifecycle();

    lifecycle.onModuleDestroy();

    expect(lifecycle.retryStrategy(1)).toBeNull();
  });

  it('caps the delay well below the 30 s Fly kill timeout', () => {
    expect(QUEUE_RETRY_MAX_MS).toBeLessThanOrEqual(5_000);
  });
});
