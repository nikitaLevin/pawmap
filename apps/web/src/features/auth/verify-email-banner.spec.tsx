import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { authHarness, fakeSession } from '@/test/auth-fakes';

import { VerifyEmailBanner } from './verify-email-banner';

const BASE = 'http://localhost';
const RESEND = `${BASE}/api/v1/auth/verify-email/resend`;
const server = setupServer();

function accepted() {
  return HttpResponse.json({ success: true, data: null, error: null, meta: null }, { status: 202 });
}

async function signedIn(emailVerified = false) {
  const session = { ...fakeSession(), user: { ...fakeSession().user, emailVerified } };
  const harness = authHarness({ login: vi.fn(() => Promise.resolve(session)) });
  await harness.manager.login({ email: 'alex@example.com', password: 'pw' });
  render(<VerifyEmailBanner baseUrl={BASE} />, { wrapper: harness.wrapper });
  return harness;
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => {
  server.close();
});

describe('VerifyEmailBanner', () => {
  it('announces its messages politely, without adding a status role to the page', async () => {
    await signedIn(false);

    const message = screen.getByTestId('verify-email-banner-message');
    expect(message).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks an unverified owner to confirm their address', async () => {
    await signedIn(false);

    expect(screen.getByText(/Confirm your email address/)).toBeInTheDocument();
    expect(screen.getByText(/alex@example.com/)).toBeInTheDocument();
  });

  it('shows nothing once the address is verified', async () => {
    await signedIn(true);

    expect(screen.queryByText(/Confirm your email address/)).not.toBeInTheDocument();
  });

  it('sends a new link with the access token and says it is on its way', async () => {
    let authorization: string | null = null;
    server.use(
      http.post(RESEND, ({ request }) => {
        authorization = request.headers.get('authorization');
        return accepted();
      }),
    );
    await signedIn(false);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByTestId('verify-email-banner-message')).toHaveTextContent(
      'Sent. Check your inbox.',
    );
    expect(authorization).toBe('Bearer access-token');
  });

  it('counts down 60 seconds before another resend is possible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.use(http.post(RESEND, () => accepted()));
    await signedIn(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });

    await user.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByRole('button', { name: 'Resend in 60 s' })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByRole('button', { name: 'Resend in 30 s' })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeEnabled();
  });

  it('explains a rate limit and still waits before the next try', async () => {
    server.use(
      http.post(RESEND, () =>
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
    await signedIn(false);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByTestId('verify-email-banner-message')).toHaveTextContent(
      'You asked for a link just now. Wait a minute, or try again tomorrow if you sent several.',
    );
    expect(screen.getByRole('button', { name: /Resend in/ })).toBeDisabled();
  });

  it('reports a failure that is not a limit without starting the countdown', async () => {
    server.use(http.post(RESEND, () => HttpResponse.error()));
    await signedIn(false);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(await screen.findByTestId('verify-email-banner-message')).toHaveTextContent(
      /Could not reach pawmap/,
    );
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeEnabled();
  });
});
