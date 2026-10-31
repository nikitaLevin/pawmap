import { PASSWORD_MIN_LENGTH } from '@pawmap/shared-types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/shared/api/api-error';
import { authHarness, router } from '@/test/auth-fakes';

import { RegisterForm } from './register-form';

vi.mock('next/navigation', () => ({ useRouter: () => router }));

function setup(overrides: Parameters<typeof authHarness>[0] = {}) {
  const harness = authHarness(overrides);
  render(<RegisterForm />, { wrapper: harness.wrapper });
  return { ...harness, user: userEvent.setup() };
}

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  values: { name?: string; email?: string; password?: string },
): Promise<void> {
  await user.type(screen.getByLabelText('Your name'), values.name ?? 'Alex');
  await user.type(screen.getByLabelText('Email'), values.email ?? 'alex@example.com');
  await user.type(screen.getByLabelText('Password'), values.password ?? 'correct horse battery');
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('RegisterForm', () => {
  beforeEach(() => {
    router.replace.mockClear();
  });

  it('asks for a longer password, with the shared minimum', async () => {
    const { api, user } = setup();

    await fill(user, { password: 'short' });

    expect(
      await screen.findByText(`Use at least ${String(PASSWORD_MIN_LENGTH)} characters.`),
    ).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();
  });

  it('asks for a name', async () => {
    const { user } = setup();

    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your name.')).toBeInTheDocument();
  });

  it('creates the account and lands on home', async () => {
    const { api, user } = setup();

    await fill(user, { name: '  Alex ' });

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/home');
    });
    expect(api.register).toHaveBeenCalledWith({
      displayName: 'Alex',
      email: 'alex@example.com',
      password: 'correct horse battery',
    });
  });

  it('stays locked after the account was created, so a second click cannot register twice', async () => {
    const { api, user } = setup();

    await fill(user, {});
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalled();
    });

    expect(screen.getByRole('button', { name: /creating account/i })).toBeDisabled();
    expect(api.register).toHaveBeenCalledOnce();
  });

  it('shows the API’s message for a taken email', async () => {
    const { user } = setup({
      register: vi.fn(() =>
        Promise.reject(new ApiRequestError(409, 'CONFLICT', 'Email is already registered')),
      ),
    });

    await fill(user, {});

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
  });

  it('explains a connection problem', async () => {
    const { user } = setup({
      register: vi.fn(() =>
        Promise.reject(new ApiRequestError(0, 'NETWORK_ERROR', 'Could not reach pawmap.')),
      ),
    });

    await fill(user, {});

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach pawmap.');
  });
});
