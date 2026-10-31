'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

import { useAuth } from './auth-provider';

/**
 * The client-side auth boundary of the `(app)` area (PLAN §7). The access token lives in
 * memory only, so a fresh tab restores it from the refresh cookie first; a visitor without
 * a session goes to the login page and comes back afterwards. The API enforces auth; this
 * only decides what to render.
 */
export function AuthGate({ children }: { readonly children: ReactNode }) {
  const { state, auth } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    void auth.restore();
  }, [auth]);

  useEffect(() => {
    if (state.status !== 'anonymous') {
      return;
    }
    // After a deliberate logout there is no page to come back to. The query is read here, in
    // the browser, so this component needs no Suspense boundary for `useSearchParams`.
    const loggedOut = state.loggedOut === true;
    const target = `${pathname}${window.location.search}`;
    router.replace(loggedOut ? '/login' : `/login?next=${encodeURIComponent(target)}`);
  }, [state, router, pathname]);

  if (state.status === 'unreachable') {
    return (
      <div className="mx-auto grid max-w-md gap-4 p-6">
        <p role="alert">
          We can&apos;t reach pawmap right now. Your session is still saved on this device.
        </p>
        <Button
          onClick={() => {
            void auth.restore();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (state.status !== 'authenticated') {
    return (
      <div role="status" className="mx-auto grid max-w-md gap-3 p-6">
        <span className="sr-only">Loading your account…</span>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  return children;
}
