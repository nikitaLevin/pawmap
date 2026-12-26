import { type Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { RedisSentLog } from './sent-log.js';

const JOB_ID = 'email.verify.00000000-0000-7000-8000-000000000e01';
const KEY = `bull:notifications:sent:${JOB_ID}`;

function fakeRedis(existing: readonly string[] = []) {
  const set = vi.fn().mockResolvedValue('OK');
  const exists = vi.fn((key: string) => Promise.resolve(existing.includes(key) ? 1 : 0));
  return { redis: { set, exists } as unknown as Redis, set, exists };
}

describe('RedisSentLog', () => {
  it('reports a job as sent once its marker exists, under the queue prefix', async () => {
    const { redis } = fakeRedis([KEY]);

    await expect(new RedisSentLog(redis, { QUEUE_PREFIX: 'bull' }).wasSent(JOB_ID)).resolves.toBe(
      true,
    );
  });

  it('reports an unknown job as not sent', async () => {
    const { redis } = fakeRedis();

    await expect(new RedisSentLog(redis, { QUEUE_PREFIX: 'bull' }).wasSent(JOB_ID)).resolves.toBe(
      false,
    );
  });

  it('marks a job with a marker that expires after a week, so markers never pile up', async () => {
    const { redis, set } = fakeRedis();

    await new RedisSentLog(redis, { QUEUE_PREFIX: 'bull' }).markSent(JOB_ID);

    expect(set).toHaveBeenCalledWith(KEY, '1', 'EX', 7 * 24 * 60 * 60);
  });
});
