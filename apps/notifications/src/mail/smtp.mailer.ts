import { createTransport, type Transporter } from 'nodemailer';

import { type Mailer, type MailMessage, PermanentMailError } from './mailer.js';

const PERMANENT_SMTP_REPLY = /^5\d\d$/;

export interface SmtpConfig {
  readonly url: string;
  readonly from: string;
}

function isPermanent(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('responseCode' in error)) {
    return false;
  }
  return PERMANENT_SMTP_REPLY.test(String(error.responseCode));
}

/** SMTP through nodemailer: Mailpit locally and in E2E. Nodemailer's own logger stays off. */
export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(private readonly config: SmtpConfig) {
    this.transport = createTransport({ url: config.url, logger: false, debug: false });
  }

  async send(message: MailMessage): Promise<void> {
    try {
      await this.transport.sendMail({
        from: this.config.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        headers: { 'X-Pawmap-Job': message.idempotencyKey },
      });
    } catch (error: unknown) {
      // A 5xx reply (unknown mailbox, refused sender) will not change on retry.
      if (isPermanent(error)) {
        throw new PermanentMailError('SMTP server refused the message');
      }
      throw new Error('SMTP send failed', { cause: error });
    }
  }

  close(): void {
    this.transport.close();
  }
}
