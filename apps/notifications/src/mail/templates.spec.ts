import { type EmailJob } from '@pawmap/shared-types';
import { describe, expect, it } from 'vitest';

import { renderEmail } from './templates.js';

const TOKEN_ID = '00000000-0000-7000-8000-000000000e01';
const VERIFY_URL = `https://pawmap.example/verify-email#token=${TOKEN_ID}.secret`;
const RESET_URL = `https://pawmap.example/reset-password#token=${TOKEN_ID}.secret`;

const VERIFY: EmailJob = {
  name: 'email.verify',
  data: { emailTokenId: TOKEN_ID, to: 'alex@example.com', displayName: 'Alex', url: VERIFY_URL },
};
const RESET: EmailJob = {
  name: 'email.password-reset',
  data: { emailTokenId: TOKEN_ID, to: 'alex@example.com', url: RESET_URL },
};
const CHANGED: EmailJob = {
  name: 'email.password-changed',
  data: { userId: TOKEN_ID, to: 'alex@example.com' },
};

describe('renderEmail', () => {
  it('greets the owner and carries the verification link in both bodies', () => {
    const email = renderEmail(VERIFY);

    expect(email.subject).toBe('Confirm your email for Caniva');
    expect(email.text).toContain('Hi Alex,');
    expect(email.text).toContain(VERIFY_URL);
    expect(email.html).toContain(`href="${VERIFY_URL}"`);
    expect(email.text).toContain('24 hours');
  });

  it('says how long a reset link works and what to do if the owner did not ask', () => {
    const email = renderEmail(RESET);

    expect(email.subject).toBe('Reset your Caniva password');
    expect(email.text).toContain(RESET_URL);
    expect(email.text).toContain('30 minutes');
    expect(email.text).toContain('ignore this email');
  });

  it('carries no link in the password-changed notice', () => {
    const email = renderEmail(CHANGED);

    expect(email.subject).toBe('Your Caniva password was changed');
    expect(email.text).not.toMatch(/https?:\/\//);
    expect(email.text).toContain('Forgot password');
  });

  it('escapes a display name in the HTML body, so markup in a name is shown as text', () => {
    const job: EmailJob = { ...VERIFY, data: { ...VERIFY.data, displayName: '<b>Rex</b> & co' } };

    const email = renderEmail(job);

    expect(email.html).toContain('&lt;b&gt;Rex&lt;/b&gt; &amp; co');
    expect(email.html).not.toContain('<b>Rex</b>');
    expect(email.text).toContain('Hi <b>Rex</b> & co,');
  });

  it('escapes quotes in the link attribute', () => {
    const job: EmailJob = {
      ...RESET,
      data: { ...RESET.data, url: 'https://pawmap.example/reset-password#token="x' },
    };

    expect(renderEmail(job).html).toContain(
      'href="https://pawmap.example/reset-password#token=&quot;x"',
    );
  });

  it('keeps user text out of the subject line', () => {
    const job: EmailJob = { ...VERIFY, data: { ...VERIFY.data, displayName: 'Evil\r\nBcc: x' } };

    expect(renderEmail(job).subject).toBe('Confirm your email for Caniva');
  });
});
