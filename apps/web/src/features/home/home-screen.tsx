'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { Button } from '@/shared/ui/button';

/** Placeholder home until the map arrives (step 18): greets the owner and offers logout. */
export function HomeScreen() {
  const { state, auth } = useAuth();
  const [logoutFailed, setLogoutFailed] = useState(false);
  const name = state.status === 'authenticated' ? state.session.user.displayName : '';

  // On success the auth gate sends the visitor to the login page.
  const logout = async (): Promise<void> => {
    setLogoutFailed(false);
    try {
      await auth.logout();
    } catch {
      setLogoutFailed(true);
    }
  };

  return (
    <main className="mx-auto grid max-w-md gap-6 p-6">
      <h1 className="text-3xl font-bold">Hi, {name}</h1>
      <p className="text-muted-foreground">
        Live walks arrive soon. Meanwhile, take a look at the map with demo dogs.
      </p>
      <Button asChild size="lg">
        <Link href="/map">Open the map preview</Link>
      </Button>
      {logoutFailed ? (
        <p role="alert" className="text-sm text-destructive">
          Could not log out. Check your connection and try again; you are still signed in.
        </p>
      ) : null}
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
