import { NOTIFICATIONS_QUEUE } from '@pawmap/shared-types';
import { Queue } from 'bullmq';

const POLL_MS = 50;
const DEFAULT_WAIT_MS = 10_000;

export interface QueuedEmail {
  readonly id: string;
  readonly name: string;
  readonly data: Readonly<Record<string, unknown>>;
}

/**
 * Reads the notifications queue the API under test writes to. Integration tests run no worker,
 * so every email the API enqueues waits there to be inspected.
 */
export class EmailQueueReader {
  private readonly queue: Queue;

  constructor(redisUrl: string, prefix: string) {
    this.queue = new Queue(NOTIFICATIONS_QUEUE, { connection: { url: redisUrl }, prefix });
  }

  async emailsTo(to: string, name?: string): Promise<readonly QueuedEmail[]> {
    const jobs = await this.queue.getJobs(['waiting', 'delayed', 'prioritized']);
    return jobs
      .filter((job) => (job.data as { to?: unknown }).to === to)
      .filter((job) => name === undefined || job.name === name)
      .map((job) => ({
        id: job.id ?? '',
        name: job.name,
        data: job.data as Record<string, unknown>,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  /** The newest email of `name` to `to`, waiting for it to appear. */
  async waitForEmail(to: string, name: string, timeoutMs = DEFAULT_WAIT_MS): Promise<QueuedEmail> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const emails = await this.emailsTo(to, name);
      const latest = emails.at(-1);
      if (latest !== undefined) {
        return latest;
      }
      if (Date.now() > deadline) {
        throw new Error(`No ${name} email to ${to} within ${String(timeoutMs)} ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  close(): Promise<void> {
    return this.queue.close();
  }
}

/** The raw token from an emailed link (`…#token=<id>.<secret>`). */
export function tokenFromLink(link: unknown): string {
  if (typeof link !== 'string') {
    throw new Error('The email has no link');
  }
  const token = new URL(link).hash.replace(/^#token=/, '');
  if (token === '') {
    throw new Error('The link carries no token');
  }
  return token;
}
