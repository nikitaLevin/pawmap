import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TimeoutError, withTimeout } from './with-timeout.js';

describe('withTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves with the value when the promise settles in time', async () => {
    const result = withTimeout(Promise.resolve('pong'), 1_000, 'redis');

    await expect(result).resolves.toBe('pong');
  });

  it('rejects with the original error when the promise rejects in time', async () => {
    const result = withTimeout(Promise.reject(new Error('ECONNREFUSED')), 1_000, 'redis');

    await expect(result).rejects.toThrow('ECONNREFUSED');
  });

  it('rejects with a TimeoutError naming the operation when the deadline passes', async () => {
    const result = withTimeout(new Promise(() => undefined), 1_000, 'redis');
    const assertion = expect(result).rejects.toThrow(new TimeoutError('redis', 1_000));

    await vi.advanceTimersByTimeAsync(1_000);

    await assertion;
  });

  it('clears its timer once the promise settles', async () => {
    await withTimeout(Promise.resolve('pong'), 1_000, 'redis');

    expect(vi.getTimerCount()).toBe(0);
  });
});
