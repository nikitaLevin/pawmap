import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authHarness, router } from '@/test/auth-fakes';

import { HomeScreen } from './home-screen';

vi.mock('next/navigation', () => ({ useRouter: () => router }));

describe('HomeScreen', () => {
  beforeEach(() => {
    router.replace.mockClear();
  });

  it('greets the signed-in owner by name', async () => {
    const { manager, wrapper } = authHarness();
    await manager.login({ email: 'alex@example.com', password: 'pw' });

    render(<HomeScreen />, { wrapper });

    expect(screen.getByRole('heading', { level: 1, name: 'Hi, Alex' })).toBeInTheDocument();
  });

  it('links to the map preview', async () => {
    const { manager, wrapper } = authHarness();
    await manager.login({ email: 'alex@example.com', password: 'pw' });

    render(<HomeScreen />, { wrapper });

    expect(screen.getByRole('link', { name: 'Open the map preview' })).toHaveAttribute(
      'href',
      '/map',
    );
  });

  it('logs out and leaves the redirect to the auth gate (one navigation, not two)', async () => {
    const { api, manager, wrapper } = authHarness();
    await manager.login({ email: 'alex@example.com', password: 'pw' });
    render(<HomeScreen />, { wrapper });

    await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }));

    expect(api.logout).toHaveBeenCalledOnce();
    expect(manager.getState().status).toBe('anonymous');
    expect(router.replace).not.toHaveBeenCalled();
  });
});
