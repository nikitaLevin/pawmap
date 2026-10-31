'use client';

import { useRouter } from 'next/navigation';

import { useAuth } from '@/features/auth/auth-provider';
import { Button } from '@/shared/ui/button';

/** Placeholder home until the map arrives (step 18): greets the owner and offers logout. */
export function HomeScreen() {
  const { state, auth } = useAuth();
  const router = useRouter();
  const name = state.status === 'authenticated' ? state.session.user.displayName : '';

  const logout = async (): Promise<void> => {
    await auth.logout();
    router.replace('/login');
  };

  return (
    <main className="mx-auto grid max-w-md gap-6 p-6">
      <h1 className="text-3xl font-bold">Hi, {name}</h1>
      <p className="text-muted-foreground">The walk map arrives soon. Your account is ready.</p>
      <Button
        variant="outline"
        onClick={() => {
          void logout();
        }}
      >
        Log out
      </Button>
    </main>
  );
}
