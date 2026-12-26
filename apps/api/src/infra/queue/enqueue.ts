import { type JobsOptions, type Queue } from 'bullmq';

import { withTimeout } from '../../common/async/with-timeout.js';

/**
 * How long an HTTP request waits for Redis to accept a job. BullMQ waits for a connection
 * indefinitely, and a stalled Redis must not hang the response.
 */
export const ENQUEUE_TIMEOUT_MS = 2_000;

export interface QueueLogger {
  error(context: object): void;
}

export interface AddRequest {
  readonly name: string;
  readonly data: unknown;
  readonly opts: JobsOptions;
  readonly timeoutMs?: number;
}

/**
 * Adds a job and reports whether it was accepted. Never throws: the callers run after their
 * database commit, and a queue outage must not turn a successful request into an error (the
 * user can ask again). Logs the job name and id only; payloads hold addresses and raw tokens.
 */
export async function addSafely(
  queue: Queue,
  logger: QueueLogger,
  request: AddRequest,
): Promise<boolean> {
  try {
    await withTimeout(
      queue.add(request.name, request.data, request.opts),
      request.timeoutMs ?? ENQUEUE_TIMEOUT_MS,
      `enqueue ${request.name}`,
    );
    return true;
  } catch (error: unknown) {
    logger.error({
      msg: 'Could not enqueue job',
      queue: queue.name,
      jobName: request.name,
      jobId: request.opts.jobId,
      reason: error instanceof Error ? error.message : 'unknown',
    });
    return false;
  }
}
