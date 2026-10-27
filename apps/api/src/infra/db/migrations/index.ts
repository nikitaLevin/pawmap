import { InitExtensions1793059200000 } from './1793059200000-init-extensions.js';

/**
 * Every migration, oldest first. Listed explicitly rather than globbed so the same list works
 * from `src/` (Vitest) and `dist/` (CLI, release command). `index.spec.ts` fails when a
 * generated migration file is not registered here.
 */
export const MIGRATIONS = [InitExtensions1793059200000];
