/** One email, rendered. */
export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /** The BullMQ job id: providers that support it drop a second send with the same key. */
  readonly idempotencyKey: string;
}

/** `MailerPort` (PLAN §3.3): SMTP for Mailpit, Resend in production, in-memory in tests. */
export interface Mailer {
  /** Throws {@link PermanentMailError} when a retry cannot help; anything else is retried. */
  send(message: MailMessage): Promise<void>;
}

/** Injection token for {@link Mailer}. */
export const MAILER = Symbol('MAILER');

/** The provider refused the message for good (bad address, bad key); the job is not retried. */
export class PermanentMailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentMailError';
  }
}

/** Keeps messages in memory (tests). `failWith` makes every following send throw. */
export class InMemoryMailer implements Mailer {
  sent: readonly MailMessage[] = [];
  private failure: Error | undefined;

  failWith(error: Error | undefined): void {
    this.failure = error;
  }

  send(message: MailMessage): Promise<void> {
    if (this.failure !== undefined) {
      return Promise.reject(this.failure);
    }
    this.sent = [...this.sent, message];
    return Promise.resolve();
  }
}

/**
 * `MAIL_TRANSPORT=disabled`: production until a sending domain is verified. Every email fails
 * permanently, so it lands in the dead-letter queue instead of silently disappearing.
 */
export class DisabledMailer implements Mailer {
  send(): Promise<void> {
    return Promise.reject(new PermanentMailError('Mail transport is disabled'));
  }
}
