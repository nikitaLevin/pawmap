import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { StrictMode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { authHarness, fakeSession } from '@/test/auth-fakes';

import { createEmailFlowsApi } from './email-flows-api';
import { VerifyEmailScreen } from './verify-email-screen';

const BASE = 'http://localhost';
const VERIFY = `${BASE}/api/v1/auth/verify-email`;
const TOKEN = `00000000-0000-7000-8000-000000000e01.${'A'.repeat(43)}`;
const server = setupServer();

function ok() {
  return HttpResponse.json({ success: true, data: null, error: null, meta: null });
}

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

function setup(url = `/verify-email#token=${TOKEN}`, harness = authHarness()) {
  window.history.replaceState(null, '', url);
  render(
    <StrictMode>
      <VerifyEmailScreen api={createEmailFlowsApi(BASE)} />
    </StrictMode>,
    { wrapper: harness.wrapper },
  );
  return harness;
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

describe('VerifyEmailScreen', () => {
  it('verifies the address once, even under StrictMode, and says so', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(VERIFY, async ({ request }) => {
        bodies.push(await request.json());
        return ok();
      }),
    );

    setup();

    expect(await screen.findByText('Your email is verified.')).toBeInTheDocument();
    expect(bodies).toEqual([{ token: TOKEN }]);
    expect(screen.getByRole('link', { name: 'Continue to pawmap' })).toHaveAttribute(
      'href',
      '/home',
    );
  });

  it('takes the token out of the address bar at once', () => {
    server.use(http.post(VERIFY, () => ok()));

    setup();

    expect(window.location.hash).toBe('');
  });

  it('refreshes a session this tab already has, so it carries the verified address', async () => {
    server.use(http.post(VERIFY, () => ok()));
    const harness = authHarness({
      refresh: vi.fn(() =>
        Promise.resolve({
          ...fakeSession(),
          user: { ...fakeSession().user, emailVerified: true },
        }),
      ),
    });
    await harness.manager.login({ email: 'alex@example.com', password: 'pw' });

    setup(undefined, harness);

    await screen.findByText('Your email is verified.');
    await vi.waitFor(() => {
      expect(harness.api.refresh).toHaveBeenCalledOnce();
    });
  });

  it('explains an expired or used link with a clear message', async () => {
    server.use(http.post(VERIFY, () => invalidToken()));

    setup();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This verification link is invalid or has expired.',
    );
    expect(screen.getByText(/send a new link/)).toBeInTheDocument();
  });

  it('says the link is broken when it carries no token, without calling the API', () => {
    let called = false;
    server.use(
      http.post(VERIFY, () => {
        called = true;
        return ok();
      }),
    );

    setup('/verify-email');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This verification link is invalid or has expired.',
    );
    expect(called).toBe(false);
  });
});
