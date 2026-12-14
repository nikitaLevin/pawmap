import { type ReactNode } from 'react';

import { AppShell } from '@/features/app-shell/app-shell';
import { AuthGate } from '@/features/auth/auth-gate';

/**
 * The signed-in area. Its pages render on the client: the access token lives in this tab's
 * memory only, so the server has no session to render with (PLAN §7).
 */
export default function AppLayout({ children }: { readonly children: ReactNode }) {
  return (
    <AuthGate>
      <AppShell>{children}</AppShell>
    </AuthGate>
  );
}
