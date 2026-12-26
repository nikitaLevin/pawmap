import { type Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { DEAD_LETTERS_MAX, RedisDeadLetters } from './dead-letters.js';

const ENTRY = {
  jobId: 'email.verify.00000000-0000-7000-8000-000000000e01',
  name: 'email.verify',
  attemptsMade: 5,
  failedReason: 'SMTP timeout',
  failedAt: '2026-12-26T10:00:00.000Z',
};
const KEY = 'bull:notifications-dead';

function fakeRedis() {
  const exec = vi.fn().mockResolvedValue([]);
  const ltrim = vi.fn(() => ({ exec }));
  const lpush = vi.fn(() => ({ ltrim }));
  const multi = vi.fn(() => ({ lpush }));
  return { redis: { multi } as unknown as Redis, lpush, ltrim, exec };
}

describe('RedisDeadLetters', () => {
  it('pushes the newest entry first and trims the list, so Redis (noeviction) never fills up', async () => {
    const { redis, lpush, ltrim, exec } = fakeRedis();

    await new RedisDeadLetters(redis, { QUEUE_PREFIX: 'bull' }).record(ENTRY);

    expect(lpush).toHaveBeenCalledWith(KEY, JSON.stringify(ENTRY));
    expect(ltrim).toHaveBeenCalledWith(KEY, 0, DEAD_LETTERS_MAX - 1);
    expect(exec).toHaveBeenCalledOnce();
  });

  it('keeps a bounded number of entries', () => {
    expect(DEAD_LETTERS_MAX).toBe(1_000);
  });

  it('refuses an entry that carries anything beyond the metadata', async () => {
    const { redis, lpush } = fakeRedis();
    const entry = { ...ENTRY, data: { url: 'https://x' } } as typeof ENTRY;

    await expect(
      new RedisDeadLetters(redis, { QUEUE_PREFIX: 'bull' }).record(entry),
    ).rejects.toThrow();
    expect(lpush).not.toHaveBeenCalled();
  });
});
