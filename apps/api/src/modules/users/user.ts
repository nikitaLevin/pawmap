import { type Interest, type UserRole } from '@pawmap/shared-types';

/** An account as the rest of the app sees it. Never carries the password hash. */
export interface User {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly interests: readonly Interest[];
  /** `null` until the email address is verified (step 9). */
  readonly emailVerifiedAt: Date | null;
  readonly role: UserRole;
  /** Shared demo account: takeover-protected (PLAN §5.3). */
  readonly isDemo: boolean;
}

export interface NewUser {
  readonly email: string;
  readonly displayName: string;
  readonly passwordHash: string;
}

/** For login only: the user together with their stored argon2id hash. */
export interface UserCredentials {
  readonly user: User;
  readonly passwordHash: string;
}
