import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/shared/api/api-error';
import { authHarness, router } from '@/test/auth-fakes';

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

  it('does not refresh again when the tab is already signed in', async () => {
    const { api, manager, wrapper } = authHarness();
    await manager.login({ email: 'alex@example.com', password: 'pw' });

    render(<AuthGate>secret page</AuthGate>, { wrapper });

    expect(screen.getByText('secret page')).toBeInTheDocument();
    expect(api.refresh).not.toHaveBeenCalled();
  });
});
