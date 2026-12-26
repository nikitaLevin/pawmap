import { describe, expect, it } from 'vitest';

import { parseWorkerEnv } from '../config/env.js';
import { createMailer } from './create-mailer.js';
import { DisabledMailer, PermanentMailError } from './mailer.js';
import { ResendMailer } from './resend.mailer.js';
import { SmtpMailer } from './smtp.mailer.js';

const BASE = { REDIS_URL: 'redis://localhost:6379', MAIL_FROM: 'pawmap <no-reply@pawmap.local>' };

describe('createMailer', () => {
  it('uses SMTP for Mailpit', () => {
    const env = parseWorkerEnv({
      ...BASE,
      MAIL_TRANSPORT: 'smtp',
      SMTP_URL: 'smtp://localhost:1025',
    });

    expect(createMailer(env)).toBeInstanceOf(SmtpMailer);
  });

  it('uses Resend when configured', () => {
    const env = parseWorkerEnv({ ...BASE, MAIL_TRANSPORT: 'resend', RESEND_API_KEY: 're_test' });

    expect(createMailer(env)).toBeInstanceOf(ResendMailer);
  });

  it('fails every email permanently while mail is disabled, so each ends as a dead letter', async () => {
    const mailer = createMailer(
      parseWorkerEnv({ REDIS_URL: BASE.REDIS_URL, MAIL_TRANSPORT: 'disabled' }),
    );

    expect(mailer).toBeInstanceOf(DisabledMailer);
    await expect(
      mailer.send({ to: 'a@example.com', subject: 's', text: 't', html: 'h', idempotencyKey: 'k' }),
    ).rejects.toBeInstanceOf(PermanentMailError);
  });
});
