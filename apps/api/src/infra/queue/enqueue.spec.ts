import { type EmailJob } from '@pawmap/shared-types';
import { type Queue } from 'bullmq';
import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addSafely, type QueueLogger } from './enqueue.js';
import { EMAIL_JOB_OPTIONS, NotificationsQueue } from './notifications.queue.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const VERIFY: EmailJob = {
  name: 'email.verify',
  data: {
    emailTokenId: TOKEN_ID,
    to: 'alex@example.com',
    displayName: 'Alex',
    url: `https://pawmap.example/verify-email#token=${TOKEN_ID}.secret`,
  },
};

function fakeQueue(add: Queue['add']): Queue {
  return { add } as unknown as Queue;
}

function silentLogger(): QueueLogger & { readonly error: ReturnType<typeof vi.fn> } {
  return { error: vi.fn<(context: object) => void>() };
}

describe('NotificationsQueue', () => {
  beforeEach(() => {
    // The refusal below is logged on purpose; keep the test output clean.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('validates the job, then adds it with a job id derived from its source record', async () => {
    const add = vi.fn().mockResolvedValue({});
    const queue = new NotificationsQueue(fakeQueue(add));

    const queued = await queue.enqueue({ job: VERIFY, sourceId: TOKEN_ID });

    expect(queued).toBe(true);
    expect(add).toHaveBeenCalledWith('email.verify', VERIFY.data, {
      ...EMAIL_JOB_OPTIONS,
      jobId: `email.verify.${TOKEN_ID}`,
    });
  });

  it('retries five times with exponential backoff and keeps no finished job', () => {
    expect(EMAIL_JOB_OPTIONS).toMatchObject({
      attempts: 5,
      backoff: { type: 'exponential' },
      removeOnComplete: true,
      removeOnFail: true,
    });
  });

  it('refuses an invalid payload without touching Redis', async () => {
    const add = vi.fn();
    const queue = new NotificationsQueue(fakeQueue(add));
    const invalid = { ...VERIFY, data: { ...VERIFY.data, to: 'nope' } } as EmailJob;

    const queued = await queue.enqueue({ job: invalid, sourceId: TOKEN_ID });

    expect(queued).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });
});

describe('addSafely', () => {
  it('reports a Redis failure as false and logs the job id, never the payload', async () => {
    const logger = silentLogger();
    const add = vi.fn().mockRejectedValue(new Error('connection refused'));

    const queued = await addSafely(fakeQueue(add), logger, {
      name: 'email.verify',
      data: VERIFY.data,
      opts: { jobId: 'job-1' },
      timeoutMs: 1_000,
    });

    expect(queued).toBe(false);
    expect(JSON.stringify(logger.error.mock.calls)).toContain('job-1');
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('alex@example.com');
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('token=');
  });

  it('gives up after the timeout, so an HTTP request never hangs on a stalled Redis', async () => {
    vi.useFakeTimers();
    const logger = silentLogger();
    const add = vi.fn().mockReturnValue(new Promise(() => undefined));

    const pending = addSafely(fakeQueue(add), logger, {
      name: 'email.verify',
      data: {},
      opts: {},
      timeoutMs: 1_000,
    });
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(pending).resolves.toBe(false);
    vi.useRealTimers();
  });
});
