import { type AuthSession } from '@pawmap/shared-types';
import { type ReactNode } from 'react';
import { vi } from 'vitest';

import { type AuthApi } from '@/features/auth/auth-api';
import { AuthProvider } from '@/features/auth/auth-provider';
import { type AuthSessionManager, createAuthSession } from '@/features/auth/auth-session';

export function fakeSession(displayName = 'Alex'): AuthSession {
  return {
    accessToken: 'access-token',
    tokenType: 'Bearer',
    expiresIn: 900,
    user: {
      id: '0192f5a0-0000-7000-8000-000000000001',
      email: 'alex@example.com',
      displayName,
      emailVerified: false,
      role: 'user',
    },
  };
}

export function fakeAuthApi(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    register: vi.fn(() => Promise.resolve(fakeSession())),
    login: vi.fn(() => Promise.resolve(fakeSession())),
    refresh: vi.fn(() => Promise.resolve(fakeSession())),
    logout: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

/** A session manager over a fake API, plus a wrapper that provides it to components. */
export function authHarness(overrides: Partial<AuthApi> = {}) {
  const api = fakeAuthApi(overrides);
  const manager: AuthSessionManager = createAuthSession({ api, locks: undefined });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <AuthProvider manager={manager}>{children}</AuthProvider>
  );
  return { api, manager, wrapper };
}

/** `next/navigation`'s router, as the forms and the gate use it. */
export const router = {
  replace: vi.fn<(href: string) => void>(),
  push: vi.fn<(href: string) => void>(),
  refresh: vi.fn<() => void>(),
};
