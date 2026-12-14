// Enum-like value lists shared by the API, the worker and the web app (PLAN §3.4).

/** Matches the Postgres `user_role` enum. Roles are never granted through the API (PLAN §5.2). */
export const USER_ROLES = ['user', 'admin'] as const;

export type UserRole = (typeof USER_ROLES)[number];

/** Owner interests a profile picks from (PLAN §1.1); stored as text in `users.interests`. */
export const INTERESTS = [
  'long_walks',
  'hiking',
  'running',
  'dog_parks',
  'fetch',
  'swimming',
  'training',
  'agility',
  'puppy_playdates',
  'dog_friendly_cafes',
  'photography',
  'travel',
] as const;

export type Interest = (typeof INTERESTS)[number];
