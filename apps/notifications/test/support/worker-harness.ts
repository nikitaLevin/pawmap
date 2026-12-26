import { randomUUID } from 'node:crypto';

import { type INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type DeadLetterEntry,
  NOTIFICATIONS_DEAD_LETTER_QUEUE,
  NOTIFICATIONS_QUEUE,
} from '@pawmap/shared-types';
import { type JobsOptions, Queue } from 'bullmq';
import { type Redis } from 'ioredis';
import { z } from 'zod';

import { REDIS_CLIENT } from '../../src/infra/redis-client.js';
import { MAILER, type Mailer } from '../../src/mail/mailer.js';
import { WorkerModule } from '../../src/worker.module.js';

const POLL_MS = 50;
const DEFAULT_WAIT_MS = 15_000;

/** The API's options (apps/api `EMAIL_JOB_OPTIONS`), with millisecond backoff to keep tests fast. */
export const FAST_EMAIL_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'fixed', delay: 20 },
  removeOnComplete: true,
  removeOnFail: true,
} as const satisfies JobsOptions;

export interface WorkerUnderTest {
  readonly app: INestApplicationContext;
  /** Adds jobs the way the API does. */
  readonly producer: Queue;
  /** The dead-letter list, newest first. */
  deadLetters(): Promise<readonly DeadLetterEntry[]>;
  close(): Promise<void>;
}

export interface WorkerHarnessOptions {
  readonly redisUrl: string;
  readonly smtpUrl: string;
  /** Replaces the configured transport (failure tests). */
  readonly mailer?: Mailer;
}

/** Boots the real WorkerModule on its own queue prefix, as `main.ts` would. */
export async function startWorker(options: WorkerHarnessOptions): Promise<WorkerUnderTest> {
  const prefix = `test-${randomUUID()}`;
  const saved = { ...process.env };
  Object.assign(process.env, {
    REDIS_URL: options.redisUrl,
    QUEUE_PREFIX: prefix,
    MAIL_TRANSPORT: 'smtp',
    SMTP_URL: options.smtpUrl,
    MAIL_FROM: 'Caniva <no-reply@caniva.test>',
    HEALTH_PORT: '0',
    LOG_LEVEL: 'silent',
  });
  try {
    const builder = Test.createTestingModule({ imports: [WorkerModule] });
    const compiled = await (
      options.mailer === undefined
        ? builder
        : builder.overrideProvider(MAILER).useValue(options.mailer)
    ).compile();
    compiled.useLogger(false);
    await compiled.init();
    const producer = new Queue(NOTIFICATIONS_QUEUE, {
      connection: { url: options.redisUrl },
      prefix,
    });
    const redis = compiled.get<Redis>(REDIS_CLIENT);
    const key = `${prefix}:${NOTIFICATIONS_DEAD_LETTER_QUEUE}`;
    return {
      app: compiled,
      producer,
      deadLetters: async () =>
        (await redis.lrange(key, 0, -1)).map((raw) => JSON.parse(raw) as DeadLetterEntry),
      close: async () => {
        await producer.close();
        await compiled.close();
      },
    };
  } finally {
    process.env = saved;
  }
}

export async function eventually<T>(
  probe: () => Promise<T | undefined>,
  what: string,
  timeoutMs = DEFAULT_WAIT_MS,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

export async function deadLetterFor(
  worker: WorkerUnderTest,
  jobId: string,
): Promise<DeadLetterEntry> {
  return eventually(async () => {
    const entries = await worker.deadLetters();
    return entries.find((entry) => entry.jobId === jobId);
  }, `a dead letter for ${jobId}`);
}

const mailpitSearchSchema = z.object({
  messages: z.array(z.object({ ID: z.string(), Subject: z.string() })),
});
const mailpitMessageSchema = z.object({ Text: z.string(), HTML: z.string() });

export interface DeliveredEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** What Mailpit received for `to`, newest first. */
export async function mailpitInbox(
  mailpitUrl: string,
  to: string,
): Promise<readonly DeliveredEmail[]> {
  const search = await fetch(
    `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
  );
  const { messages } = mailpitSearchSchema.parse(await search.json());
  return Promise.all(
    messages.map(async (message) => {
      const response = await fetch(`${mailpitUrl}/api/v1/message/${message.ID}`);
      const body = mailpitMessageSchema.parse(await response.json());
      return { subject: message.Subject, text: body.Text, html: body.HTML };
    }),
  );
}
