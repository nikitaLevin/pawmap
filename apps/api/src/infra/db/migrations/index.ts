import { InitExtensions1793059200000 } from './1793059200000-init-extensions.js';
import { AddUsersAndRefreshTokens1793440080450 } from './1793440080450-add-users-and-refresh-tokens.js';
import { AddRefreshTokenGrace1793449714625 } from './1793449714625-add-refresh-token-grace.js';
import { AddRefreshTokenParent1793454637219 } from './1793454637219-add-refresh-token-parent.js';
import { AddDogs1798272512628 } from './1798272512628-add-dogs.js';
import { AddEmailTokens1798278396322 } from './1798278396322-add-email-tokens.js';

/**
 * Every migration, oldest first. Listed explicitly rather than globbed so the same list works
 * from `src/` (Vitest) and `dist/` (CLI, release command). `index.spec.ts` fails when a
 * generated migration file is not registered here.
 */
export const MIGRATIONS = [
  InitExtensions1793059200000,
  AddUsersAndRefreshTokens1793440080450,
  AddRefreshTokenGrace1793449714625,
  AddRefreshTokenParent1793454637219,
  AddDogs1798272512628,
  AddEmailTokens1798278396322,
];
