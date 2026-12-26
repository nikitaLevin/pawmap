import { Injectable, type OnModuleDestroy } from '@nestjs/common';

const QUEUE_RETRY_MIN_MS = 1_000;
/** BullMQ's default backs off to 20 s; shutdown must notice a dead Redis well inside Fly's 30 s. */
export const QUEUE_RETRY_MAX_MS = 5_000;

/**
 * Reconnect policy for BullMQ's connections (the same as the API's
 * `infra/queue/queue-connection.ts`). BullMQ closes them with `QUIT`, which ioredis holds while
 * Redis is unreachable; once shutdown starts the next reconnect gives up instead, which fails
 * the queued `QUIT` and lets the close finish.
 */
@Injectable()
export class QueueConnectionLifecycle implements OnModuleDestroy {
  private stopping = false;

  readonly retryStrategy = (attempt: number): number | null =>
    this.stopping
      ? null
      : Math.max(Math.min(Math.exp(attempt), QUEUE_RETRY_MAX_MS), QUEUE_RETRY_MIN_MS);

  onModuleDestroy(): void {
    this.stopping = true;
  }
}
