import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createEmailFlowsApi } from './email-flows-api';
import { ForgotPasswordForm } from './forgot-password-form';

const BASE = 'http://localhost';
const FORGOT = `${BASE}/api/v1/auth/password/forgot`;
const CHECK_INBOX =
  'If an account exists for that address, we have sent it a link to choose a new password. Check your inbox (and spam folder); the link works for 30 minutes.';
const server = setupServer();

function accepted() {
  return HttpResponse.json({ success: true, data: null, error: null, meta: null }, { status: 202 });
}

function setup() {
  render(<ForgotPasswordForm api={createEmailFlowsApi(BASE)} />);
  return userEvent.setup();
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

describe('ForgotPasswordForm', () => {
  it('sends the normalised address and shows the check-your-inbox message', async () => {
    let body: unknown;
    server.use(
      http.post(FORGOT, async ({ request }) => {
        body = await request.json();
        return accepted();
      }),
    );
    const user = setup();

    await user.type(screen.getByLabelText('Email'), ' Alex@Example.com ');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText(CHECK_INBOX)).toBeInTheDocument();
    expect(body).toEqual({ email: 'alex@example.com' });
  });

  it('shows exactly the same message for any address, registered or not', async () => {
    server.use(http.post(FORGOT, () => accepted()));
    const first = setup();
    await first.type(screen.getByLabelText('Email'), 'nobody@example.com');
    await first.click(screen.getByRole('button', { name: 'Send reset link' }));
    const unknown = (await screen.findByRole('status')).textContent;

    document.body.innerHTML = '';
    const second = setup();
    await second.type(screen.getByLabelText('Email'), 'alex@example.com');
    await second.click(screen.getByRole('button', { name: 'Send reset link' }));
    const known = (await screen.findByRole('status')).textContent;

    expect(known).toBe(unknown);
  });

  it('asks for a valid address before sending anything', async () => {
    let called = false;
    server.use(
      http.post(FORGOT, () => {
        called = true;
        return accepted();
      }),
    );
    const user = setup();

    await user.type(screen.getByLabelText('Email'), 'alex');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('explains a rate limit in plain words', async () => {
    server.use(
      http.post(FORGOT, () =>
        HttpResponse.json(
          {
            success: false,
            data: null,
            error: { code: 'RATE_LIMITED', message: 'Too many requests' },
            meta: null,
          },
          { status: 429 },
        ),
      ),
    );
    const user = setup();

    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Wait a few minutes and try again.',
    );
  });

  it('links back to the login page', () => {
    setup();

    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });
});
