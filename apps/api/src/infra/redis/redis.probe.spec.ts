import { type Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { RedisProbe } from './redis.probe.js';

function clientWith(ping: () => Promise<string>): Redis {
  return { ping } as unknown as Redis;
}

describe('RedisProbe', () => {
  it('is named redis', () => {
    expect(new RedisProbe(clientWith(vi.fn())).name).toBe('redis');
  });

  it('resolves when Redis answers PONG', async () => {
    await expect(
      new RedisProbe(clientWith(() => Promise.resolve('PONG'))).ping(),
    ).resolves.toBeUndefined();
  });

  it('propagates a failed command', async () => {
    await expect(
      new RedisProbe(clientWith(() => Promise.reject(new Error('ECONNREFUSED')))).ping(),
    ).rejects.toThrow('ECONNREFUSED');
  });
});
