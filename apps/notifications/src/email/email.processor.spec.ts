import { Logger } from '@nestjs/common';
import { type DeadLetterEntry } from '@pawmap/shared-types';
import { type Job, UnrecoverableError } from 'bullmq';
import { type Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryMailer, PermanentMailError } from '../mail/mailer.js';
import { type DeadLetters } from './dead-letters.js';
import { EmailProcessor } from './email.processor.js';
import { type SentLog } from './sent-log.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const JOB_ID = `email.verify.${TOKEN_ID}`;
const URL_WITH_TOKEN = `https://pawmap.example/verify-email#token=${TOKEN_ID}.SECRETSECRET`;
const DATA = {
  emailTokenId: TOKEN_ID,
  to: 'alex@example.com',
  displayName: 'Alex',
  url: URL_WITH_TOKEN,
};

function job(overrides: Partial<Job> = {}): Job {
  return {
    id: JOB_ID,
    name: 'email.verify',
    data: DATA,
    attemptsMade: 1,
    opts: { attempts: 5 },
    ...overrides,
  } as Job;
}

class FakeSentLog implements SentLog {
  readonly sent = new Set<string>();

  wasSent(jobId: string): Promise<boolean> {
    return Promise.resolve(this.sent.has(jobId));
  }

  markSent(jobId: string): Promise<void> {
    this.sent.add(jobId);
    return Promise.resolve();
  }
}

class FakeDeadLetters implements DeadLetters {
  entries: readonly DeadLetterEntry[] = [];

  record(entry: DeadLetterEntry): Promise<void> {
    this.entries = [...this.entries, entry];
    return Promise.resolve();
  }
}

function setup() {
  const mailer = new InMemoryMailer();
  const sentLog = new FakeSentLog();
  const deadLetters = new FakeDeadLetters();
  const processor = new EmailProcessor(mailer, sentLog, deadLetters, { status: 'ready' } as Redis);
  return { mailer, sentLog, deadLetters, processor };
}

/** Everything the processor logged, as one string. */
function captureLogs(): () => string {
  const calls: unknown[] = [];
  for (const level of ['log', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
      calls.push(args);
    });
  }
  return () => JSON.stringify(calls);
}

describe('EmailProcessor', () => {
  beforeEach(() => {
    // Failures are logged on purpose; tests that read the logs install their own spies.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('process', () => {
    it('renders and sends the email, keyed by the job id', async () => {
      const { mailer, processor } = setup();

      await processor.process(job());

      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0]).toMatchObject({
        to: 'alex@example.com',
        subject: 'Confirm your email for pawmap',
        idempotencyKey: JOB_ID,
      });
    });

    it('sends a job once, even when it runs again after a lost acknowledgement', async () => {
      const { mailer, processor } = setup();

      await processor.process(job());
      await processor.process(job());

      expect(mailer.sent).toHaveLength(1);
    });

    it('refuses an invalid payload without retrying and without sending', async () => {
      const { mailer, processor } = setup();

      await expect(
        processor.process(job({ data: { ...DATA, to: 'nope' } })),
      ).rejects.toBeInstanceOf(UnrecoverableError);
      expect(mailer.sent).toHaveLength(0);
    });

    it('refuses an unknown job name without retrying', async () => {
      const { processor } = setup();

      await expect(processor.process(job({ name: 'email.unknown' }))).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
    });

    it('stops retrying when the provider refuses the message for good', async () => {
      const { mailer, processor } = setup();
      mailer.failWith(new PermanentMailError('Resend answered 422'));

      await expect(processor.process(job())).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it('lets a temporary failure through for BullMQ to retry, and records nothing as sent', async () => {
      const { mailer, sentLog, processor } = setup();
      mailer.failWith(new Error('ECONNRESET'));

      await expect(processor.process(job())).rejects.toThrow('ECONNRESET');
      expect(sentLog.sent.size).toBe(0);
    });

    it('logs the job id but never the address or the link', async () => {
      const logs = captureLogs();
      const { processor } = setup();

      await processor.process(job());

      expect(logs()).toContain(JOB_ID);
      expect(logs()).not.toContain('alex@example.com');
      expect(logs()).not.toContain('SECRETSECRET');
    });
  });

  describe('onFailed', () => {
    it('records a job that used up its attempts as a dead letter without its payload', async () => {
      const { deadLetters, processor } = setup();

      await processor.onFailed(job({ attemptsMade: 5 }), new Error('SMTP timeout'));

      expect(deadLetters.entries).toHaveLength(1);
      expect(deadLetters.entries[0]).toMatchObject({
        jobId: JOB_ID,
        name: 'email.verify',
        attemptsMade: 5,
        failedReason: 'SMTP timeout',
      });
      expect(Object.keys(deadLetters.entries[0] ?? {}).sort()).toEqual([
        'attemptsMade',
        'failedAt',
        'failedReason',
        'jobId',
        'name',
      ]);
      expect(JSON.stringify(deadLetters.entries)).not.toContain('alex@example.com');
      expect(JSON.stringify(deadLetters.entries)).not.toContain('SECRETSECRET');
    });

    it('records an unrecoverable failure at once', async () => {
      const { deadLetters, processor } = setup();

      await processor.onFailed(job({ attemptsMade: 1 }), new UnrecoverableError('Invalid job'));

      expect(deadLetters.entries).toHaveLength(1);
    });

    it('records nothing while attempts remain', async () => {
      const { deadLetters, processor } = setup();

      await processor.onFailed(job({ attemptsMade: 2 }), new Error('SMTP timeout'));

      expect(deadLetters.entries).toHaveLength(0);
    });

    it('logs the failure with the job id and reason only', async () => {
      const logs = captureLogs();
      const { processor } = setup();

      await processor.onFailed(job({ attemptsMade: 2 }), new Error('SMTP timeout'));

      expect(logs()).toContain(JOB_ID);
      expect(logs()).toContain('SMTP timeout');
      expect(logs()).not.toContain('alex@example.com');
      expect(logs()).not.toContain('SECRETSECRET');
    });

    it('survives a dead-letter write that fails, logging it instead', async () => {
      const logs = captureLogs();
      const { deadLetters, processor } = setup();
      vi.spyOn(deadLetters, 'record').mockRejectedValue(new Error('Redis down'));

      await expect(
        processor.onFailed(job({ attemptsMade: 5 }), new Error('SMTP timeout')),
      ).resolves.toBeUndefined();
      expect(logs()).toContain('Redis down');
    });
  });

  describe('onStalled', () => {
    it('logs a stalled job by id, since BullMQ fails a job that stalls too often without a failed event', () => {
      const logs = captureLogs();
      const { processor } = setup();

      processor.onStalled(JOB_ID);

      expect(logs()).toContain(JOB_ID);
      expect(logs()).toContain('stalled');
    });
  });
});
