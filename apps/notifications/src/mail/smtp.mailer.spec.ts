import { afterEach, describe, expect, it, vi } from 'vitest';

import { type MailMessage, PermanentMailError } from './mailer.js';

const sendMail = vi.fn();
const close = vi.fn();
const createTransport = vi.fn(() => ({ sendMail, close }));
vi.mock('nodemailer', () => ({ createTransport }));

const { SmtpMailer } = await import('./smtp.mailer.js');

const MESSAGE: MailMessage = {
  to: 'alex@example.com',
  subject: 'Confirm your email for pawmap',
  text: 'Hi Alex',
  html: '<p>Hi Alex</p>',
  idempotencyKey: 'email.verify.00000000-0000-7000-8000-000000000e01',
};

describe('SmtpMailer', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('connects to the configured server with nodemailer logging off', () => {
    new SmtpMailer({ url: 'smtp://mailpit:1025', from: 'pawmap <no-reply@pawmap.local>' });

    // Transport options, not per-message defaults: only these switch nodemailer's logger off.
    expect(createTransport).toHaveBeenCalledWith({
      url: 'smtp://mailpit:1025',
      logger: false,
      debug: false,
    });
  });

  it('sends from the configured sender and tags the message with the job id', async () => {
    sendMail.mockResolvedValue({});
    const mailer = new SmtpMailer({ url: 'smtp://x', from: 'pawmap <no-reply@pawmap.local>' });

    await mailer.send(MESSAGE);

    expect(sendMail).toHaveBeenCalledWith({
      from: 'pawmap <no-reply@pawmap.local>',
      to: MESSAGE.to,
      subject: MESSAGE.subject,
      text: MESSAGE.text,
      html: MESSAGE.html,
      headers: { 'X-Pawmap-Job': MESSAGE.idempotencyKey },
    });
  });

  it('treats a 5xx reply as permanent', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('550 no such user'), { responseCode: 550 }));
    const mailer = new SmtpMailer({ url: 'smtp://x', from: 'f' });

    await expect(mailer.send(MESSAGE)).rejects.toBeInstanceOf(PermanentMailError);
  });

  it.each([
    ['a 4xx reply', Object.assign(new Error('421 try later'), { responseCode: 421 })],
    ['a network error', new Error('ECONNREFUSED')],
  ])('treats %s as temporary', async (_label, error) => {
    sendMail.mockRejectedValue(error);
    const mailer = new SmtpMailer({ url: 'smtp://x', from: 'f' });

    const caught = await mailer.send(MESSAGE).catch((reason: unknown) => reason);

    expect(caught).toBeInstanceOf(Error);
    expect(caught).not.toBeInstanceOf(PermanentMailError);
  });

  it('closes the transport', () => {
    new SmtpMailer({ url: 'smtp://x', from: 'f' }).close();

    expect(close).toHaveBeenCalledOnce();
  });
});
