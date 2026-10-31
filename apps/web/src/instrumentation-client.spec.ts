import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('client instrumentation', () => {
  it('turns off zod’s eval-based compiler, which the CSP (no unsafe-eval) blocks', async () => {
    await import('./instrumentation-client');

    expect(z.config().jitless).toBe(true);
  });
});
