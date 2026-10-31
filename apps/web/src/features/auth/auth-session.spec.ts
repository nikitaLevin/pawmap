import { type AuthSession } from '@pawmap/shared-types';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { ApiRequestError } from '@/shared/api/api-error';

import { type AuthApi } from './auth-api';
import { createAuthSession, type RequestFn } from './auth-session';

/** Narrows a mock to the generic request signature the session expects. */
function asRequest(mock: (path: string, options: { accessToken?: string }) => Promise<unknown>) {
  return mock as unknown as RequestFn;
}

function session(accessToken: string): AuthSession {
  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: 900,
    user: {
      id: '0192f5a0-0000-7000-8000-000000000001',
      email: 'alex@example.com',
      displayName: 'Alex',
      emailVerified: false,
      role: 'user',
    },
  };
}

const unauthenticated = (): ApiRequestError =>
  new ApiRequestError(401, 'UNAUTHENTICATED', 'Session expired, log in again');

function fakeApi(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    register: vi.fn(() => Promise.resolve(session('registered'))),
    login: vi.fn(() => Promise.resolve(session('logged-in'))),
    refresh: vi.fn(() => Promise.resolve(session('refreshed'))),
    logout: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

const credentials = { email: 'alex@example.com', password: 'correct horse battery' };

describe('createAuthSession', () => {
  it('starts unknown, before the session is restored', () => {
    expect(createAuthSession({ api: fakeApi(), locks: undefined }).getState()).toEqual({
      status: 'unknown',
    });
  });

  describe('restore', () => {
    it('refreshes from the cookie and becomes authenticated', async () => {
      const auth = createAuthSession({ api: fakeApi(), locks: undefined });

      await auth.restore();

      expect(auth.getState()).toEqual({ status: 'authenticated', session: session('refreshed') });
    });

    it('becomes anonymous when there is no valid cookie', async () => {
      const api = fakeApi({ refresh: vi.fn(() => Promise.reject(unauthenticated())) });
      const auth = createAuthSession({ api, locks: undefined });

      await auth.restore();

      expect(auth.getState()).toEqual({ status: 'anonymous' });
    });

    it('becomes anonymous when the API cannot be reached', async () => {
      const api = fakeApi({
        refresh: vi.fn(() => Promise.reject(new ApiRequestError(0, 'NETWORK_ERROR', 'offline'))),
      });
      const auth = createAuthSession({ api, locks: undefined });

      await auth.restore();

      expect(auth.getState()).toEqual({ status: 'anonymous' });
    });

    it('refreshes only once when restored twice at the same time (React strict mode)', async () => {
      const api = fakeApi();
      const auth = createAuthSession({ api, locks: undefined });

      await Promise.all([auth.restore(), auth.restore()]);

      expect(api.refresh).toHaveBeenCalledOnce();
    });

    it('does nothing once the state is known', async () => {
      const api = fakeApi();
      const auth = createAuthSession({ api, locks: undefined });
      await auth.login(credentials);

      await auth.restore();

      expect(api.refresh).not.toHaveBeenCalled();
    });
  });

  it('notifies subscribers of every change and stops after unsubscribing', async () => {
    const auth = createAuthSession({ api: fakeApi(), locks: undefined });
    const listener = vi.fn();
    const unsubscribe = auth.subscribe(listener);

    await auth.login(credentials);
    unsubscribe();
    await auth.logout();

    expect(listener).toHaveBeenCalledOnce();
  });

  it('logs in and registers into an authenticated session', async () => {
    const auth = createAuthSession({ api: fakeApi(), locks: undefined });

    await auth.register({ ...credentials, displayName: 'Alex' });

    expect(auth.getState()).toEqual({ status: 'authenticated', session: session('registered') });
  });

  it('keeps the state when a login fails, and rethrows for the form', async () => {
    const api = fakeApi({ login: vi.fn(() => Promise.reject(unauthenticated())) });
    const auth = createAuthSession({ api, locks: undefined });

    await expect(auth.login(credentials)).rejects.toBeInstanceOf(ApiRequestError);
    expect(auth.getState()).toEqual({ status: 'unknown' });
  });

  it('logs out locally even when the API call fails', async () => {
    const api = fakeApi({ logout: vi.fn(() => Promise.reject(new Error('offline'))) });
    const auth = createAuthSession({ api, locks: undefined });
    await auth.login(credentials);

    await auth.logout();

    expect(auth.getState()).toEqual({ status: 'anonymous' });
  });

  describe('authorizedRequest', () => {
    const dataSchema = z.object({ ok: z.boolean() });

    it('sends the current access token', async () => {
      const request = vi.fn(() => Promise.resolve({ ok: true }));
      const auth = createAuthSession({
        api: fakeApi(),
        locks: undefined,
        request: asRequest(request),
      });
      await auth.login(credentials);

      const data = await auth.authorizedRequest('/api/v1/me', { schema: dataSchema });

      expect(data).toEqual({ ok: true });
      expect(request).toHaveBeenCalledWith(
        '/api/v1/me',
        expect.objectContaining({ accessToken: 'logged-in' }),
      );
    });

    it('refreshes once on 401 and retries with the new token', async () => {
      const request = vi
        .fn<(path: string, options: { accessToken?: string }) => Promise<{ ok: boolean }>>()
        .mockRejectedValueOnce(unauthenticated())
        .mockResolvedValueOnce({ ok: true });
      const auth = createAuthSession({
        api: fakeApi(),
        locks: undefined,
        request: asRequest(request),
      });
      await auth.login(credentials);

      const data = await auth.authorizedRequest('/api/v1/me', { schema: dataSchema });

      expect(data).toEqual({ ok: true });
      expect(request.mock.calls.map(([, options]) => options.accessToken)).toEqual([
        'logged-in',
        'refreshed',
      ]);
    });

    it('signs out when the refresh fails too', async () => {
      const request = vi.fn(() => Promise.reject(unauthenticated()));
      const api = fakeApi({ refresh: vi.fn(() => Promise.reject(unauthenticated())) });
      const auth = createAuthSession({ api, locks: undefined, request: asRequest(request) });
      await auth.login(credentials);

      await expect(auth.authorizedRequest('/api/v1/me', { schema: dataSchema })).rejects.toThrow(
        ApiRequestError,
      );
      expect(auth.getState()).toEqual({ status: 'anonymous' });
    });

    it('does not retry other errors', async () => {
      const request = vi.fn(() =>
        Promise.reject(new ApiRequestError(409, 'CONFLICT', 'Already friends')),
      );
      const api = fakeApi();
      const auth = createAuthSession({ api, locks: undefined, request: asRequest(request) });
      await auth.login(credentials);

      await expect(
        auth.authorizedRequest('/api/v1/x', { schema: dataSchema }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(api.refresh).not.toHaveBeenCalled();
    });

    it('refuses to run without a session', async () => {
      const auth = createAuthSession({ api: fakeApi(), locks: undefined });

      await expect(
        auth.authorizedRequest('/api/v1/me', { schema: dataSchema }),
      ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    });
  });
});
