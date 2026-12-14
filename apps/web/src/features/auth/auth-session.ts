import { type AuthSession, type LoginInput, type RegisterInput } from '@pawmap/shared-types';
import { type z } from 'zod';

import { ApiRequestError } from '@/shared/api/api-error';
import { requestJson, type RequestJsonOptions } from '@/shared/api/request-json';
import { createRefreshCoordinator, type RefreshLocks } from '@/shared/auth/refresh-coordinator';

import { type AuthApi } from './auth-api';

/**
 * - `unknown`: before the first refresh on load has answered.
 * - `unreachable`: it could not be answered (offline, 5xx); the cookie may still be valid.
 * - `anonymous`: the API said there is no session. `loggedOut` marks a deliberate logout.
 */
export type SessionState =
  | { readonly status: 'unknown' }
  | { readonly status: 'unreachable' }
  | { readonly status: 'anonymous'; readonly loggedOut?: true }
  | { readonly status: 'authenticated'; readonly session: AuthSession };

export const UNKNOWN_SESSION: SessionState = Object.freeze({ status: 'unknown' });
const UNREACHABLE: SessionState = Object.freeze({ status: 'unreachable' });
const ANONYMOUS: SessionState = Object.freeze({ status: 'anonymous' });
const LOGGED_OUT: SessionState = Object.freeze({ status: 'anonymous', loggedOut: true });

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
  /** Revokes the session on the API first; throws (and stays signed in) if that fails. */
  readonly logout: () => Promise<void>;
  /** The access token for GraphQL's auth link (`shared/graphql`); `null` when signed out. */
  readonly getAccessToken: () => string | null;
  /**
   * A new access token after the API refused the current one. The same single-flight,
   * Web-Locked coordinator as the REST retry, so GraphQL and REST never refresh twice.
   * Rejects (and signs out on 401/403) like any refresh.
   */
  readonly refreshAccessToken: () => Promise<string>;
  /** A REST call with the access token; on 401 it refreshes once and retries. */
  readonly authorizedRequest: <T extends z.ZodType>(
    path: string,
    options: AuthorizedOptions<T>,
  ) => Promise<z.infer<T>>;
}

/** Only these mean "there is no session"; anything else says nothing about the cookie. */
function isRejection(error: unknown): boolean {
  return error instanceof ApiRequestError && (error.status === 401 || error.status === 403);
}

/** The tab's session: an external store for React plus the auth actions. */
export function createAuthSession(options: AuthSessionOptions): AuthSessionManager {
  const request = options.request ?? requestJson;
  const listeners = new Set<() => void>();
  let state: SessionState = UNKNOWN_SESSION;
  // Bumped by logout: a refresh that started earlier must not sign the owner back in.
  let epoch = 0;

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
      const startedAt = epoch;
      try {
        const session = await options.api.refresh();
        if (epoch !== startedAt) {
          throw new ApiRequestError(401, 'UNAUTHENTICATED', 'Logged out');
        }
        authenticated(session);
        return session;
      } catch (error: unknown) {
        if (epoch === startedAt) {
          settleFailedRefresh(error);
        }
        throw error;
      }
    },
  });

  /** A rejected cookie ends the session; an unreachable API leaves what the tab already has. */
  function settleFailedRefresh(error: unknown): void {
    if (isRejection(error)) {
      setState(ANONYMOUS);
    } else if (state.status === 'unknown' || state.status === 'unreachable') {
      setState(UNREACHABLE);
    }
  }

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
      if (state.status !== 'unknown' && state.status !== 'unreachable') {
        return;
      }
      // The outcome is in the state; the gate decides what to show.
      await coordinator.refresh().catch(() => undefined);
    },
    login: async (input) => {
      authenticated(await options.api.login(input));
    },
    register: async (input) => {
      authenticated(await options.api.register(input));
    },
    logout: async () => {
      // The cookie is httpOnly, so only the API can revoke it. Forgetting the session locally
      // without that would let the next visitor of a shared device be signed in again.
      await options.api.logout();
      epoch += 1;
      setState(LOGGED_OUT);
    },
    getAccessToken: () => (state.status === 'authenticated' ? state.session.accessToken : null),
    refreshAccessToken: async () => (await coordinator.refresh()).accessToken,
    authorizedRequest: withRetry,
  };
}
