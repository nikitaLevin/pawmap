import { type Interest } from '@pawmap/shared-types';
import { useEffect, useRef } from 'react';

import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';

import { INTEREST_LABELS } from './interest-labels';

export interface Profile {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly interests: readonly Interest[];
  readonly emailVerified: boolean;
}

interface ProfileViewProps {
  readonly profile: Profile;
  readonly onEdit: () => void;
  /** After the editor closes, so focus does not fall back to the page. */
  readonly focusEditButton?: boolean;
}

/**
 * The owner's profile as others will see it later (step 11). Every user-written value is
 * rendered as React text, never as HTML: a bio with markup shows the markup.
 */
export function ProfileView({ profile, onEdit, focusEditButton = false }: ProfileViewProps) {
  const editButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusEditButton) {
      editButton.current?.focus();
    }
  }, [focusEditButton]);
  return (
    <Card>
      <CardContent className="grid gap-5 pt-6">
        <div className="grid gap-1">
          <h2 className="text-2xl font-bold break-words">{profile.displayName}</h2>
          <p className="text-sm text-muted-foreground break-all">{profile.email}</p>
          {profile.emailVerified ? null : <Badge variant="outline">Email not verified</Badge>}
        </div>
        <section className="grid gap-1" aria-labelledby="profile-about">
          <h3 id="profile-about" className="text-sm font-semibold">
            About
          </h3>
          {profile.bio === null ? (
            <p className="text-sm text-muted-foreground">No bio yet.</p>
          ) : (
            // Plain text; line breaks are kept by CSS, not by turning them into markup.
            <p data-testid="profile-bio" className="whitespace-pre-line break-words">
              {profile.bio}
            </p>
          )}
        </section>
        <section className="grid gap-2" aria-labelledby="profile-interests">
          <h3 id="profile-interests" className="text-sm font-semibold">
            Interests
          </h3>
          {profile.interests.length === 0 ? (
            <p className="text-sm text-muted-foreground">No interests yet.</p>
          ) : (
            <ul aria-label="Interests" className="flex flex-wrap gap-2">
              {profile.interests.map((interest) => (
                <li key={interest}>
                  <Badge>{INTEREST_LABELS[interest]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Button ref={editButton} variant="outline" onClick={onEdit}>
          Edit profile
        </Button>
      </CardContent>
    </Card>
  );
}
