import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  type EmailJob,
  InvalidEmailJobError,
  NOTIFICATIONS_QUEUE,
  parseEmailJob,
} from '@pawmap/shared-types';
import { type Job, UnrecoverableError } from 'bullmq';
import { type Redis } from 'ioredis';

import { REDIS_CLIENT } from '../infra/redis-client.js';
import { MAILER, type Mailer, PermanentMailError } from '../mail/mailer.js';
import { renderEmail } from '../mail/templates.js';
import { DEAD_LETTERS, type DeadLetters } from './dead-letters.js';
import { SENT_LOG, type SentLog } from './sent-log.js';

/** Emails are small and the provider is remote: a few in parallel keep a burst short. */
const CONCURRENCY = 5;

function parse(job: Job): EmailJob {
  try {
    return parseEmailJob(job.name, job.data);
  } catch (error: unknown) {
    if (error instanceof InvalidEmailJobError) {
      // Validated again here: the queue is shared state, and a bad job never gets better.
      throw new UnrecoverableError(error.message);
    }
    throw error;
  }
}

function isFinalFailure(job: Job, error: Error): boolean {
  return error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
}

/**
 * Consumes `notifications` (PLAN §3.3). Logs carry the job id and name only: payloads hold
 * addresses and links with raw single-use tokens.
 */
@Processor(NOTIFICATIONS_QUEUE, { concurrency: CONCURRENCY })
export class EmailProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(SENT_LOG) private readonly sentLog: SentLog,
    @Inject(DEAD_LETTERS) private readonly deadLetters: DeadLetters,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const email = parse(job);
    const jobId = job.id ?? `${job.name}.unknown`;
    if (await this.sentLog.wasSent(jobId)) {
      this.logger.log({ msg: 'Email already sent; skipped', jobId, jobName: job.name });
      return;
    }
    try {
      await this.mailer.send({ to: email.data.to, ...renderEmail(email), idempotencyKey: jobId });
    } catch (error: unknown) {
      if (error instanceof PermanentMailError) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
    await this.sentLog.markSent(jobId);
    this.logger.log({ msg: 'Email sent', jobId, jobName: job.name });
  }

  /** Every failed attempt is logged; the last one also leaves a dead letter. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job | undefined, error: Error): Promise<void> {
    this.logger.error({
      msg: 'Email job failed',
      jobId: job?.id,
      jobName: job?.name,
      attemptsMade: job?.attemptsMade,
      reason: error.message,
    });
    if (job === undefined || !isFinalFailure(job, error)) {
      return;
    }
    try {
      await this.deadLetters.record({
        jobId: job.id ?? `${job.name}.unknown`,
        name: job.name,
        attemptsMade: job.attemptsMade,
        failedReason: error.message,
        failedAt: new Date().toISOString(),
      });
    } catch (deadLetterError: unknown) {
      this.logger.error({
        msg: 'Could not record a dead letter',
        jobId: job.id,
        reason: deadLetterError instanceof Error ? deadLetterError.message : 'unknown',
      });
    }
  }

  /**
   * A job whose worker died mid-send (OOM, SIGKILL after the kill timeout) is retried once;
   * stalling again fails it without a `failed` event, so this log is its only trace.
   */
  @OnWorkerEvent('stalled')
  onStalled(jobId: string): void {
    this.logger.warn({ msg: 'Email job stalled; the worker running it stopped', jobId });
  }

  /**
   * With Redis gone no job can be in flight, and a graceful close would wait on the worker's
   * blocking connection forever; force-close instead so shutdown finishes.
   */
  async onModuleDestroy(): Promise<void> {
    if (this.redis.status !== 'ready') {
      await this.worker.close(true);
    }
  }
}
