import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/shared/api/api-error';
import { authHarness, router } from '@/test/auth-fakes';

import { LoginForm } from './login-form';

vi.mock('next/navigation', () => ({ useRouter: () => router }));

function setup(overrides: Parameters<typeof authHarness>[0] = {}, next?: string) {
  const harness = authHarness(overrides);
  render(<LoginForm next={next} />, { wrapper: harness.wrapper });
  return { ...harness, user: userEvent.setup() };
}

describe('LoginForm', () => {
  beforeEach(() => {
    router.replace.mockClear();
  });

  it('shows what is missing and does not call the API for an empty form', async () => {
    const { api, user } = setup();

    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(api.login).not.toHaveBeenCalled();
  });

  it('logs in with the normalised email and goes to the requested page', async () => {
    const { api, manager, user } = setup({}, '/home?tab=dogs');

    await user.type(screen.getByLabelText('Email'), '  Alex@Example.com ');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/home?tab=dogs');
    });
    expect(api.login).toHaveBeenCalledWith({
      email: 'alex@example.com',
      password: 'correct horse battery',
    });
    expect(manager.getState().status).toBe('authenticated');
  });

  it('stays locked after a successful login, so a second click cannot send it twice', async () => {
    const { api, user } = setup();

    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalled();
    });

    expect(screen.getByRole('button', { name: /logging in/i })).toBeDisabled();
    expect(api.login).toHaveBeenCalledOnce();
  });

  it('never redirects off the site, whatever `next` says', async () => {
    const { user } = setup({}, '//evil.example/steal');

    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/home');
    });
  });

  it('shows the API’s message when the credentials are wrong', async () => {
    const { user } = setup({
      login: vi.fn(() =>
        Promise.reject(new ApiRequestError(401, 'UNAUTHENTICATED', 'Wrong email or password')),
      ),
    });

    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('explains a rate limit in plain words', async () => {
    const { user } = setup({
      login: vi.fn(() =>
        Promise.reject(new ApiRequestError(429, 'RATE_LIMITED', 'ThrottlerException')),
      ),
    });

    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i);
  });

  it('links to the forgot-password page', () => {
    setup();

    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('links to registration', () => {
    setup();

    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
  });
});
