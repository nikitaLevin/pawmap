'use client';

import { createContext, type ReactNode, use, useState, useSyncExternalStore } from 'react';

import { browserLocks } from '@/shared/auth/refresh-coordinator';

import { createAuthApi } from './auth-api';
import {
  type AuthSessionManager,
  createAuthSession,
  type SessionState,
  UNKNOWN_SESSION,
} from './auth-session';

const AuthContext = createContext<AuthSessionManager | null>(null);

let browserSession: AuthSessionManager | undefined;

/**
 * One session per tab. On the server every render gets its own throwaway one, so nothing is
 * ever shared between requests (the server never holds a user's token).
 */
function tabSession(): AuthSessionManager {
  if (typeof window === 'undefined') {
    return createAuthSession({ api: createAuthApi(), locks: undefined });
  }
  browserSession ??= createAuthSession({ api: createAuthApi(), locks: browserLocks() });
  return browserSession;
}

interface AuthProviderProps {
  readonly children: ReactNode;
  /** Tests pass their own; the app uses the tab's session. */
  readonly manager?: AuthSessionManager;
}

/** Provides the tab's in-memory session to the auth forms and the `(app)` area. */
export function AuthProvider({ children, manager }: AuthProviderProps) {
  const [value] = useState(() => manager ?? tabSession());
  return <AuthContext value={value}>{children}</AuthContext>;
}

export interface UseAuth {
  readonly state: SessionState;
  readonly auth: AuthSessionManager;
}

export function useAuth(): UseAuth {
  const auth = use(AuthContext);
  if (auth === null) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  const state = useSyncExternalStore(auth.subscribe, auth.getState, () => UNKNOWN_SESSION);
  return { state, auth };
}
