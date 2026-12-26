'use client';

import { ApolloProvider } from '@apollo/client/react';
import { usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { VerifyEmailBanner } from '@/features/auth/verify-email-banner';
import { createApolloClient } from '@/shared/graphql/apollo-client';
import { BottomNav } from '@/shared/ui/bottom-nav';

import { APP_SECTIONS } from './app-sections';

/**
 * The signed-in frame, inside `AuthGate`: one Apollo Client for this session (its token
 * comes from, and its refreshes go through, the tab's session manager), the page, and the
 * bottom navigation. It mounts only while signed in, so a logout drops the client and its
 * cache with it.
 */
export function AppShell({ children }: { readonly children: ReactNode }) {
  const { auth } = useAuth();
  const [client] = useState(() => createApolloClient({ session: auth }));
  const pathname = usePathname();
  return (
    <ApolloProvider client={client}>
      <div className="flex h-dvh flex-col">
        <VerifyEmailBanner />
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        <BottomNav items={APP_SECTIONS} currentPath={pathname} />
      </div>
    </ApolloProvider>
  );
}
