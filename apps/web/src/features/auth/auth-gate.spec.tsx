import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/shared/api/api-error';
import { authHarness, fakeSession, router } from '@/test/auth-fakes';

import { AuthGate } from './auth-gate';

vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/home' }));

describe('AuthGate', () => {
  beforeEach(() => {
    router.replace.mockClear();
  });

  it('restores the session from the cookie, then shows the page', async () => {
    const { wrapper } = authHarness();

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
    expect(await screen.findByText('secret page')).toBeInTheDocument();
  });

  it('sends an anonymous visitor to log in, remembering the page', async () => {
    const { wrapper } = authHarness({
      refresh: vi.fn(() => Promise.reject(new ApiRequestError(401, 'UNAUTHENTICATED', 'x'))),
    });

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fhome');
    });
    expect(screen.queryByText('secret page')).not.toBeInTheDocument();
  });

  it('keeps the owner on the page and offers a retry when the API cannot be reached', async () => {
    const refresh = vi
      .fn<() => Promise<ReturnType<typeof fakeSession>>>()
      .mockRejectedValueOnce(new ApiRequestError(0, 'NETWORK_ERROR', 'offline'))
      .mockResolvedValueOnce(fakeSession());
    const { wrapper } = authHarness({ refresh });
    const user = userEvent.setup();

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    expect(await screen.findByRole('alert')).toHaveTextContent(/can.t reach pawmap/i);
    expect(router.replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('secret page')).toBeInTheDocument();
  });

  it('keeps the requested page (query included) when sending a visitor to log in', async () => {
    window.history.replaceState(null, '', '/home?tab=dogs');
    const { wrapper } = authHarness({
      refresh: vi.fn(() => Promise.reject(new ApiRequestError(401, 'UNAUTHENTICATED', 'x'))),
    });

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login?next=%2Fhome%3Ftab%3Ddogs');
    });
    window.history.replaceState(null, '', '/');
  });

  it('does not send a visitor who just logged out to a page to come back to', async () => {
    const { manager, wrapper } = authHarness();
    await manager.login({ email: 'alex@example.com', password: 'pw' });
    render(<AuthGate>secret page</AuthGate>, { wrapper });

    await act(async () => {
      await manager.logout();
    });

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login');
    });
    expect(router.replace).not.toHaveBeenCalledWith(expect.stringContaining('next='));
  });

  it('announces loading without hiding it from screen readers (no aria-busy on the status)', () => {
    const { wrapper } = authHarness();

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    expect(screen.getByRole('status')).not.toHaveAttribute('aria-busy');
  });

  it('does not refresh again when the tab is already signed in', async () => {
    const { api, manager, wrapper } = authHarness();
    await manager.login({ email: 'alex@example.com', password: 'pw' });

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    expect(screen.getByText('secret page')).toBeInTheDocument();
    expect(api.refresh).not.toHaveBeenCalled();
  });
});
