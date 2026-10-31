'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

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
    if (state.status === 'anonymous') {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [state.status, router, pathname]);

  if (state.status !== 'authenticated') {
    return (
      <div role="status" aria-busy="true" className="mx-auto grid max-w-md gap-3 p-6">
        <span className="sr-only">Loading your account…</span>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  return children;
}
