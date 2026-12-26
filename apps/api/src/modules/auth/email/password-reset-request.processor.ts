import { OnWorkerEvent, Processor } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';
import { type Redis } from 'ioredis';

import { RedisAwareWorkerHost } from '../../../infra/queue/redis-aware-worker-host.js';
import { REDIS_CLIENT } from '../../../infra/redis/redis-client.js';
import {
  PASSWORD_RESET_REQUESTS_QUEUE,
  passwordResetRequestSchema,
} from './password-reset-requests.js';
import { PasswordResetService } from './password-reset.service.js';

/** Runs in the API: looks the account up and, if there is one, issues and emails a reset link. */
@Processor(PASSWORD_RESET_REQUESTS_QUEUE)
export class PasswordResetRequestProcessor extends RedisAwareWorkerHost {
  private readonly logger = new Logger(PasswordResetRequestProcessor.name);

  constructor(
    private readonly resets: PasswordResetService,
    @Inject(REDIS_CLIENT) redis: Redis,
  ) {
    super(redis);
  }

  async process(job: Job): Promise<void> {
    const parsed = passwordResetRequestSchema.safeParse(job.data);
    if (!parsed.success) {
      throw new UnrecoverableError('Invalid password reset request');
    }
    await this.resets.issueFor(parsed.data.email);
  }

  /** Logged without the payload, which holds an email address. */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error({
      msg: 'Password reset request failed',
      jobId: job?.id,
      attemptsMade: job?.attemptsMade,
      reason: error.message,
    });
  }
}
