import { type WorkerEnv } from '../config/env.js';
import { DisabledMailer, type Mailer } from './mailer.js';
import { ResendMailer } from './resend.mailer.js';
import { SmtpMailer } from './smtp.mailer.js';

/** Picks the adapter for `MAIL_TRANSPORT`; the env schema guarantees what each one needs. */
export function createMailer(env: WorkerEnv): Mailer {
  switch (env.MAIL_TRANSPORT) {
    case 'smtp':
      return new SmtpMailer({ url: env.SMTP_URL ?? '', from: env.MAIL_FROM ?? '' });
    case 'resend':
      return new ResendMailer({ apiKey: env.RESEND_API_KEY ?? '', from: env.MAIL_FROM ?? '' });
    case 'disabled':
      return new DisabledMailer();
  }
}
