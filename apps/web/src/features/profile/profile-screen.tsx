'use client';

import { useQuery } from '@apollo/client/react';
import { useState } from 'react';

import { DogsSection } from '@/features/dogs/dogs-section';
import { ThemeToggle } from '@/shared/theme/theme-toggle';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

import { MY_PROFILE_QUERY } from './profile.documents';
import { ProfileForm } from './profile-form';
import { ProfileView } from './profile-view';

/** `/profile`: the owner's own profile and dogs, their edit forms, and the appearance setting. */
export function ProfileScreen() {
  return (
    <main className="mx-auto grid max-w-md gap-6 p-6">
      <h1 className="text-3xl font-bold">Profile</h1>
      <ProfileSection />
      <DogsSection />
      <section aria-labelledby="appearance-heading" className="grid gap-3">
        <h2 id="appearance-heading" className="text-lg font-bold">
          Appearance
        </h2>
        <p className="text-sm text-muted-foreground">
          Follow your device, or keep Caniva light or dark.
        </p>
        <ThemeToggle />
      </section>
    </main>
  );
}

function ProfileSection() {
  const { data, error, refetch } = useQuery(MY_PROFILE_QUERY);
  const [editing, setEditing] = useState(false);
  // Set once the editor has been closed, so the view hands focus back to its Edit button.
  const [editorClosed, setEditorClosed] = useState(false);

  if (data !== undefined) {
    return editing ? (
      <ProfileForm
        profile={data.me}
        onDone={() => {
          setEditing(false);
          setEditorClosed(true);
        }}
      />
    ) : (
      <ProfileView
        profile={data.me}
        focusEditButton={editorClosed}
        onEdit={() => {
          setEditing(true);
        }}
      />
    );
  }
  if (error !== undefined) {
    return (
      <div className="grid gap-3">
        <p role="alert">Could not load your profile. Check your connection and try again.</p>
        <Button
          variant="outline"
          onClick={() => {
            // A failed retry shows up as `error` again.
            refetch().catch(() => undefined);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">Loading your profile…</span>
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
