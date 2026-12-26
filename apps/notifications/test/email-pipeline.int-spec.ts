import { randomUUID } from 'node:crypto';

import { emailJobId } from '@pawmap/shared-types';
import { RedisContainer } from '@testcontainers/redis';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { HealthServer } from '../src/health/health-server.js';
import { type Mailer, type MailMessage, PermanentMailError } from '../src/mail/mailer.js';
import { REDIS_IMAGE } from './support/images.js';
import {
  deadLetterFor,
  eventually,
  FAST_EMAIL_JOB_OPTIONS,
  mailpitInbox,
  startWorker,
  type WorkerUnderTest,
} from './support/worker-harness.js';

const SECRET = 'S3CR3TS3CR3TS3CR3TS3CR3TS3CR3TS3CR3TS3CR3T';
const SHUTDOWN_BUDGET_MS = 15_000;
const SETTLE_MS = 1_000;

function verifyJob(to: string) {
  const emailTokenId = randomUUID();
  return {
    id: emailJobId('email.verify', emailTokenId),
    data: {
      emailTokenId,
      to,
      displayName: 'Alex',
      url: `https://pawmap.test/verify-email#token=${emailTokenId}.${SECRET}`,
    },
  };
}

function uniqueAddress(): string {
  return `owner-${randomUUID()}@example.com`;
}

/** Fails every send and counts the attempts. */
class FailingMailer implements Mailer {
  attempts = 0;

  constructor(private readonly error: Error) {}

  send(_message: MailMessage): Promise<void> {
    this.attempts += 1;
    return Promise.reject(this.error);
  }
}

describe('notifications worker with SMTP (Mailpit)', () => {
  let worker: WorkerUnderTest | undefined;
  const mailpit = (): string => inject('mailpitUrl');

  beforeAll(async () => {
    worker = await startWorker({ redisUrl: inject('redisUrl'), smtpUrl: inject('smtpUrl') });
  });

  afterAll(async () => {
    await worker?.close();
  });

  const started = (): WorkerUnderTest => {
    if (worker === undefined) {
      throw new Error('worker not started');
    }
    return worker;
  };

  it('serves its health check', async () => {
    const port = started().app.get(HealthServer).port();

    expect((await fetch(`http://127.0.0.1:${String(port)}/health`)).status).toBe(200);
  });

  it('delivers a verification email with the link in the body', async () => {
    const to = uniqueAddress();
    const job = verifyJob(to);

    await started().producer.add('email.verify', job.data, {
      ...FAST_EMAIL_JOB_OPTIONS,
      jobId: job.id,
    });

    const [email] = await eventually(async () => {
      const inbox = await mailpitInbox(mailpit(), to);
      return inbox.length > 0 ? inbox : undefined;
    }, 'the verification email');
    expect(email?.subject).toBe('Confirm your email for pawmap');
    expect(email?.text).toContain(job.data.url);
  });

  it('sends one email per job id, even when the same job is queued again after it ran', async () => {
    const to = uniqueAddress();
    const job = verifyJob(to);
    const opts = { ...FAST_EMAIL_JOB_OPTIONS, jobId: job.id };

    await started().producer.add('email.verify', job.data, opts);
    await eventually(async () => {
      const inbox = await mailpitInbox(mailpit(), to);
      return inbox.length > 0 ? inbox : undefined;
    }, 'the first email');
    // Completed jobs are removed, so BullMQ accepts the id again; the sent-marker must stop it.
    await started().producer.add('email.verify', job.data, opts);
    await eventually(
      async () =>
        (await started().producer.getJobCountByTypes('wait', 'active')) === 0 ? true : undefined,
      'the second job to be processed',
    );

    // A late duplicate would arrive within moments; give it the chance before counting.
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect(await mailpitInbox(mailpit(), to)).toHaveLength(1);
  });

  it('deduplicates a job id while the first job is still queued', async () => {
    const job = verifyJob(uniqueAddress());
    const opts = { ...FAST_EMAIL_JOB_OPTIONS, jobId: job.id, delay: 60_000 };

    await started().producer.add('email.verify', job.data, opts);
    await started().producer.add('email.verify', job.data, opts);

    expect(await started().producer.getDelayedCount()).toBe(1);
    await (await started().producer.getJob(job.id))?.remove();
  });
});

describe('notifications worker when sending fails', () => {
  const transient = new FailingMailer(new Error('SMTP timeout'));
  let worker: WorkerUnderTest | undefined;

  beforeAll(async () => {
    worker = await startWorker({
      redisUrl: inject('redisUrl'),
      smtpUrl: inject('smtpUrl'),
      mailer: transient,
    });
  });

  afterAll(async () => {
    await worker?.close();
  });

  const started = (): WorkerUnderTest => {
    if (worker === undefined) {
      throw new Error('worker not started');
    }
    return worker;
  };

  it('retries with backoff, then leaves a dead letter without the payload and removes the job', async () => {
    const job = verifyJob(uniqueAddress());
    const before = transient.attempts;

    await started().producer.add('email.verify', job.data, {
      ...FAST_EMAIL_JOB_OPTIONS,
      jobId: job.id,
    });
    const entry = await deadLetterFor(started(), job.id);

    expect(entry).toMatchObject({ jobId: job.id, attemptsMade: 3, failedReason: 'SMTP timeout' });
    expect(JSON.stringify(entry)).not.toContain(job.data.to);
    expect(JSON.stringify(entry)).not.toContain(SECRET);
    expect(transient.attempts - before).toBe(3);
    expect(await started().producer.getJob(job.id)).toBeUndefined();
  });

  it('sends an invalid payload straight to the dead letters, without retrying', async () => {
    const job = verifyJob('not-an-email');
    const before = transient.attempts;

    await started().producer.add('email.verify', job.data, {
      ...FAST_EMAIL_JOB_OPTIONS,
      jobId: job.id,
    });
    const entry = await deadLetterFor(started(), job.id);

    expect(entry.attemptsMade).toBe(1);
    expect(entry.failedReason).toContain('to');
    expect(entry.failedReason).not.toContain('not-an-email');
    expect(transient.attempts).toBe(before);
  });
});

describe('notifications worker when the provider refuses for good', () => {
  const permanent = new FailingMailer(new PermanentMailError('Resend answered 422'));
  let worker: WorkerUnderTest | undefined;

  beforeAll(async () => {
    worker = await startWorker({
      redisUrl: inject('redisUrl'),
      smtpUrl: inject('smtpUrl'),
      mailer: permanent,
    });
  });

  afterAll(async () => {
    await worker?.close();
  });

  it('stops after one attempt', async () => {
    if (worker === undefined) {
      throw new Error('worker not started');
    }
    const job = verifyJob(uniqueAddress());

    await worker.producer.add('email.verify', job.data, {
      ...FAST_EMAIL_JOB_OPTIONS,
      jobId: job.id,
    });
    const entry = await deadLetterFor(worker, job.id);

    expect(entry.attemptsMade).toBe(1);
    expect(permanent.attempts).toBe(1);
  });
});

describe('notifications worker shutdown', () => {
  it('finishes quickly when Redis is already gone', async () => {
    const redis = await new RedisContainer(REDIS_IMAGE).start();
    const worker = await startWorker({
      redisUrl: redis.getConnectionUrl(),
      smtpUrl: inject('smtpUrl'),
    });
    await worker.producer.close();
    await redis.stop();
    const startedAt = Date.now();

    await worker.app.close();

    expect(Date.now() - startedAt).toBeLessThan(SHUTDOWN_BUDGET_MS);
  });
});
