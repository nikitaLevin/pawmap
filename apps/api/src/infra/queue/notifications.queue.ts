import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import {
  type EmailJob,
  emailJobId,
  InvalidEmailJobError,
  NOTIFICATIONS_QUEUE,
  parseEmailJob,
} from '@pawmap/shared-types';
import { type JobsOptions, type Queue } from 'bullmq';

import { addSafely } from './enqueue.js';

const BACKOFF_BASE_MS = 10_000;

/**
 * Five attempts, 10 s doubling (10 s … 160 s, about 5 minutes in all). Finished jobs are
 * removed: their links carry raw tokens. A job that used up its attempts is removed too; the
 * worker records it in the dead-letter queue without its payload (PLAN §3.3).
 */
export const EMAIL_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: BACKOFF_BASE_MS },
  removeOnComplete: true,
  removeOnFail: true,
} as const satisfies JobsOptions;

/** An email to send once the database work that caused it has committed. */
export interface PendingEmail {
  readonly job: EmailJob;
  /** The record the email is about (an email token, or the reset that changed a password). */
  readonly sourceId: string;
}

/** Producer for the notifications worker (PLAN §3.3). */
@Injectable()
export class NotificationsQueue {
  private readonly logger = new Logger(NotificationsQueue.name);

  constructor(@InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue) {}

  /** Validates, then adds the job. False when it was not queued; never throws. */
  async enqueue({ job, sourceId }: PendingEmail): Promise<boolean> {
    try {
      parseEmailJob(job.name, job.data);
    } catch (error: unknown) {
      if (!(error instanceof InvalidEmailJobError)) {
        throw error;
      }
      this.logger.error({ msg: 'Refused to enqueue an invalid email job', reason: error.message });
      return false;
    }
    return addSafely(this.queue, this.logger, {
      name: job.name,
      data: job.data,
      opts: { ...EMAIL_JOB_OPTIONS, jobId: emailJobId(job.name, sourceId) },
    });
  }
}
