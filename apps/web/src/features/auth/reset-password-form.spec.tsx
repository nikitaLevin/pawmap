import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { StrictMode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createEmailFlowsApi } from './email-flows-api';
import { ResetPasswordForm } from './reset-password-form';

const BASE = 'http://localhost';
const RESET = `${BASE}/api/v1/auth/password/reset`;
const TOKEN = `00000000-0000-7000-8000-000000000e01.${'A'.repeat(43)}`;
const NEW_PASSWORD = 'a brand new passphrase';
const server = setupServer();

function invalidToken() {
  return HttpResponse.json(
    {
      success: false,
      data: null,
      error: { code: 'INVALID_TOKEN', message: 'This link is invalid or has expired.' },
      meta: null,
    },
    { status: 400 },
  );
}

function setup(url = `/reset-password#token=${TOKEN}`) {
  window.history.replaceState(null, '', url);
  // StrictMode renders and runs effects twice: the first read strips the fragment, and the
  // token must survive the second pass.
  render(
    <StrictMode>
      <ResetPasswordForm api={createEmailFlowsApi(BASE)} />
    </StrictMode>,
  );
  return userEvent.setup();
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  window.history.replaceState(null, '', '/');
});
afterAll(() => {
  server.close();
});

describe('ResetPasswordForm', () => {
  it('takes the token out of the address bar as soon as it opens', () => {
    setup();

    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/reset-password');
  });

  it('sets the new password with the token from the link, then points to the login', async () => {
    let body: unknown;
    server.use(
      http.post(RESET, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ success: true, data: null, error: null, meta: null });
      }),
    );
    const user = setup();

    await user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByText(/Your password was changed/)).toBeInTheDocument();
    expect(body).toEqual({ token: TOKEN, newPassword: NEW_PASSWORD });
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('asks for a password that meets the rules before sending anything', async () => {
    let called = false;
    server.use(
      http.post(RESET, () => {
        called = true;
        return invalidToken();
      }),
    );
    const user = setup();

    await user.type(screen.getByLabelText('New password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByText(/at least 8 characters/)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('explains an expired or used link and offers a new one', async () => {
    server.use(http.post(RESET, () => invalidToken()));
    const user = setup();

    await user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This reset link is invalid or has expired. Links work once, for 30 minutes.',
    );
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('says the link is broken when it carries no token, without a form', () => {
    setup('/reset-password');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This reset link is invalid or has expired.',
    );
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });

  it('treats a malformed token like an expired one, without asking the API', () => {
    setup('/reset-password#token=not-a-token');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This reset link is invalid or has expired.',
    );
  });
});
