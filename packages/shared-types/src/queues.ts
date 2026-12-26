// BullMQ queues shared by the API (producer) and the notifications worker (consumer), PLAN §3.3.
// The producer validates before enqueueing and the consumer validates again before sending.
import { z } from 'zod';

import { displayNameSchema, emailSchema } from './schemas/auth.js';

export const NOTIFICATIONS_QUEUE = 'notifications';
/** Redis list (after the queue prefix) of jobs that used up their attempts, as metadata only. */
export const NOTIFICATIONS_DEAD_LETTER_QUEUE = 'notifications-dead';

const linkSchema = z.url({ protocol: /^https?$/ });

/**
 * Payloads hold only what the email needs. Links carry a raw single-use token, which is why
 * jobs are removed on completion and dead letters keep no payload.
 */
export const EMAIL_JOB_SCHEMAS = {
  'email.verify': z.strictObject({
    emailTokenId: z.uuid(),
    to: emailSchema,
    displayName: displayNameSchema,
    url: linkSchema,
  }),
  'email.password-reset': z.strictObject({
    emailTokenId: z.uuid(),
    to: emailSchema,
    url: linkSchema,
  }),
  'email.password-changed': z.strictObject({
    userId: z.uuid(),
    to: emailSchema,
  }),
} as const;

export type EmailJobName = keyof typeof EMAIL_JOB_SCHEMAS;
export type EmailJobData<N extends EmailJobName> = z.infer<(typeof EMAIL_JOB_SCHEMAS)[N]>;
export type EmailJob = {
  [N in EmailJobName]: { readonly name: N; readonly data: EmailJobData<N> };
}[EmailJobName];

export const EMAIL_JOB_NAMES = Object.keys(EMAIL_JOB_SCHEMAS) as readonly EmailJobName[];

export function isEmailJobName(name: string): name is EmailJobName {
  return Object.hasOwn(EMAIL_JOB_SCHEMAS, name);
}

/** Thrown for a job that can never succeed; its message names fields, never values. */
export class InvalidEmailJobError extends Error {
  constructor(name: string, fields: readonly string[]) {
    super(`Invalid ${name} job: ${fields.length > 0 ? fields.join(', ') : 'unknown job name'}`);
    this.name = 'InvalidEmailJobError';
  }
}

/** Validates a job by name. Throws {@link InvalidEmailJobError}. */
export function parseEmailJob(name: string, data: unknown): EmailJob {
  if (!isEmailJobName(name)) {
    throw new InvalidEmailJobError(name, []);
  }
  const result = EMAIL_JOB_SCHEMAS[name].safeParse(data);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.') || issue.code);
    throw new InvalidEmailJobError(name, fields);
  }
  return { name, data: result.data } as EmailJob;
}

/**
 * One job id per email and source record (the email token, or the event), so a retried HTTP
 * request never queues a second email. BullMQ refuses custom ids that contain `:`.
 */
export function emailJobId(name: EmailJobName, sourceId: string): string {
  return `${name}.${sourceId}`;
}

/** What the dead-letter queue keeps about a job that used up its attempts. */
export const deadLetterEntrySchema = z.strictObject({
  jobId: z.string().min(1),
  name: z.string().min(1),
  attemptsMade: z.number().int().nonnegative(),
  failedReason: z.string(),
  failedAt: z.iso.datetime(),
});

export type DeadLetterEntry = z.infer<typeof deadLetterEntrySchema>;
