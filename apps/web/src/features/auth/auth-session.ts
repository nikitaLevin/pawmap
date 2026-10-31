import { type AuthSession, type LoginInput, type RegisterInput } from '@pawmap/shared-types';
import { type z } from 'zod';

import { ApiRequestError } from '@/shared/api/api-error';
import { requestJson, type RequestJsonOptions } from '@/shared/api/request-json';
import { createRefreshCoordinator, type RefreshLocks } from '@/shared/auth/refresh-coordinator';

import { type AuthApi } from './auth-api';

/** `unknown` until the first refresh on load has answered. */
export type SessionState =
  | { readonly status: 'unknown' }
  | { readonly status: 'anonymous' }
  | { readonly status: 'authenticated'; readonly session: AuthSession };

export const UNKNOWN_SESSION: SessionState = Object.freeze({ status: 'unknown' });
const ANONYMOUS: SessionState = Object.freeze({ status: 'anonymous' });

type AuthorizedOptions<T extends z.ZodType> = Omit<RequestJsonOptions<T>, 'accessToken'>;
export type RequestFn = <T extends z.ZodType>(
  path: string,
  options: RequestJsonOptions<T>,
) => Promise<z.infer<T>>;

export interface AuthSessionOptions {
  readonly api: AuthApi;
  readonly locks: RefreshLocks | undefined;
  readonly request?: RequestFn;
}

export interface AuthSessionManager {
  readonly getState: () => SessionState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Called on load of the `(app)` area: the access token lives in memory only (PLAN §7). */
  readonly restore: () => Promise<void>;
  readonly login: (input: LoginInput) => Promise<void>;
  readonly register: (input: RegisterInput) => Promise<void>;
  readonly logout: () => Promise<void>;
  /** A REST call with the access token; on 401 it refreshes once and retries. */
  readonly authorizedRequest: <T extends z.ZodType>(
    path: string,
    options: AuthorizedOptions<T>,
  ) => Promise<z.infer<T>>;
}

/** The tab's session: an external store for React plus the auth actions. */
export function createAuthSession(options: AuthSessionOptions): AuthSessionManager {
  const request = options.request ?? requestJson;
  const listeners = new Set<() => void>();
  let state: SessionState = UNKNOWN_SESSION;

  const setState = (next: SessionState): void => {
    state = next;
    listeners.forEach((listener) => {
      listener();
    });
  };
  const authenticated = (session: AuthSession): void => {
    setState({ status: 'authenticated', session });
  };

  const coordinator = createRefreshCoordinator({
    locks: options.locks,
    refresh: async () => {
      try {
        const session = await options.api.refresh();
        authenticated(session);
        return session;
      } catch (error: unknown) {
        setState(ANONYMOUS);
        throw error;
      }
    },
  });

  const withRetry = async <T extends z.ZodType>(
    path: string,
    requestOptions: AuthorizedOptions<T>,
  ): Promise<z.infer<T>> => {
    if (state.status !== 'authenticated') {
      throw new ApiRequestError(401, 'UNAUTHENTICATED', 'Log in to continue');
    }
    try {
      return await request(path, { ...requestOptions, accessToken: state.session.accessToken });
    } catch (error: unknown) {
      if (!(error instanceof ApiRequestError) || error.status !== 401) {
        throw error;
      }
    }
    const { accessToken } = await coordinator.refresh();
    return request(path, { ...requestOptions, accessToken });
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore: async () => {
      if (state.status !== 'unknown') {
        return;
      }
      // Any failure leaves the tab anonymous; the cause is not the user's to act on here.
      await coordinator.refresh().catch(() => undefined);
    },
    login: async (input) => {
      authenticated(await options.api.login(input));
    },
    register: async (input) => {
      authenticated(await options.api.register(input));
    },
    logout: async () => {
      // The cookie is httpOnly, so only the API can clear it; locally the tab forgets either way.
      await options.api.logout().catch(() => undefined);
      setState(ANONYMOUS);
    },
    authorizedRequest: withRetry,
  };
}
