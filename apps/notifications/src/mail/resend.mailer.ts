import { type Mailer, type MailMessage, PermanentMailError } from './mailer.js';

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
const REQUEST_TIMEOUT_MS = 10_000;
const TOO_MANY_REQUESTS = 429;
const FIRST_SERVER_ERROR = 500;

export interface ResendConfig {
  readonly apiKey: string;
  /** e.g. `Caniva <no-reply@your-domain>`, on a domain verified in Resend (SPF, DKIM). */
  readonly from: string;
}

/**
 * Resend over its HTTP API (PLAN §8). The job id goes in `Idempotency-Key`, so a retry after a
 * lost response does not send twice. Errors carry the status only: response bodies may echo
 * the request, and the key must never reach a log.
 */
export class ResendMailer implements Mailer {
  constructor(
    private readonly config: ResendConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: MailMessage): Promise<void> {
    const response = await this.fetchFn(RESEND_EMAILS_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.config.apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': message.idempotencyKey,
      },
      body: JSON.stringify({
        from: this.config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) {
      return;
    }
    const reason = `Resend answered ${String(response.status)}`;
    if (response.status === TOO_MANY_REQUESTS || response.status >= FIRST_SERVER_ERROR) {
      throw new Error(reason);
    }
    throw new PermanentMailError(reason);
  }
}
