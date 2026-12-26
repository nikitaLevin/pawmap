import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { emailSchema } from '@pawmap/shared-types';
import { type JobsOptions, type Queue } from 'bullmq';
import { z } from 'zod';

import { addSafely } from '../../../infra/queue/enqueue.js';

/**
 * API-internal queue for "forgot password" requests. The HTTP handler only enqueues, whether or
 * not the account exists, so its answer and timing reveal nothing; the account-dependent work
 * happens in {@link PasswordResetRequestProcessor}, in the API process.
 */
export const PASSWORD_RESET_REQUESTS_QUEUE = 'password-reset-requests';
export const PASSWORD_RESET_REQUESTED = 'password-reset.requested';

export const passwordResetRequestSchema = z.strictObject({ email: emailSchema });

const RETRY_BASE_MS = 2_000;

/** A failed lookup (Neon waking up) is retried; nothing is kept once it is done. */
export const PASSWORD_RESET_REQUEST_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: RETRY_BASE_MS },
  removeOnComplete: true,
  removeOnFail: true,
} as const satisfies JobsOptions;

/** Injection token for {@link PasswordResetRequests}. */
export const PASSWORD_RESET_REQUESTS = Symbol('PASSWORD_RESET_REQUESTS');

export interface PasswordResetRequests {
  /** False when the request could not be queued; never throws. */
  enqueue(email: string): Promise<boolean>;
}

@Injectable()
export class BullPasswordResetRequests implements PasswordResetRequests {
  private readonly logger = new Logger(BullPasswordResetRequests.name);

  constructor(@InjectQueue(PASSWORD_RESET_REQUESTS_QUEUE) private readonly queue: Queue) {}

  enqueue(email: string): Promise<boolean> {
    return addSafely(this.queue, this.logger, {
      name: PASSWORD_RESET_REQUESTED,
      data: passwordResetRequestSchema.parse({ email }),
      opts: PASSWORD_RESET_REQUEST_OPTIONS,
    });
  }
}
