import { describe, expect, it, vi } from 'vitest';

import { PermanentMailError, type MailMessage } from './mailer.js';
import { ResendMailer } from './resend.mailer.js';

const MESSAGE: MailMessage = {
  to: 'alex@example.com',
  subject: 'Confirm your email for pawmap',
  text: 'Hi Alex',
  html: '<p>Hi Alex</p>',
  idempotencyKey: 'email.verify.00000000-0000-7000-8000-000000000e01',
};

function mailerAnswering(status: number) {
  const fetchFn = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(JSON.stringify({ message: 'secret details' }), { status })),
  );
  const mailer = new ResendMailer(
    { apiKey: 're_test_key', from: 'pawmap <hi@pawmap.example>' },
    fetchFn,
  );
  return { fetchFn, mailer };
}

describe('ResendMailer', () => {
  it('posts the message to the Resend API with the job id as idempotency key', async () => {
    const { fetchFn, mailer } = mailerAnswering(200);

    await mailer.send(MESSAGE);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer re_test_key');
    expect(new Headers(init?.headers).get('idempotency-key')).toBe(MESSAGE.idempotencyKey);
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual({
      from: 'pawmap <hi@pawmap.example>',
      to: ['alex@example.com'],
      subject: MESSAGE.subject,
      text: MESSAGE.text,
      html: MESSAGE.html,
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([429, 500, 503])('treats %s as temporary, so the job is retried', async (status) => {
    const { mailer } = mailerAnswering(status);

    const error = await mailer.send(MESSAGE).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PermanentMailError);
  });

  it.each([400, 401, 403, 422])(
    'treats %s as permanent, so the job is not retried',
    async (status) => {
      const { mailer } = mailerAnswering(status);

      await expect(mailer.send(MESSAGE)).rejects.toBeInstanceOf(PermanentMailError);
    },
  );

  it('never puts the response body or the API key into the error', async () => {
    const { mailer } = mailerAnswering(401);

    await expect(mailer.send(MESSAGE)).rejects.toThrow(/^Resend answered 401$/);
  });
});
