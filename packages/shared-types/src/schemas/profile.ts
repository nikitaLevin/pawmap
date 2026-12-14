import { z } from 'zod';

import { BIO_MAX, INTERESTS_MAX } from '../constants.js';
import { INTERESTS } from '../enums.js';
import { displayNameSchema } from './auth.js';

/** Trimmed; a blank bio is stored as `null`, so "no bio" has one representation. */
export const bioSchema = z
  .string()
  .trim()
  .max(BIO_MAX)
  .nullable()
  .transform((bio) => (bio === null || bio === '' ? null : bio));

/** Picked from the shared list, at most {@link INTERESTS_MAX}, each once. */
export const interestsSchema = z
  .array(z.enum(INTERESTS))
  .max(INTERESTS_MAX)
  .refine((interests) => new Set(interests).size === interests.length, {
    message: 'Each interest can be picked once',
  });

/**
 * GraphQL `updateMe(input)`: a partial patch of the owner's own profile. Strict, so a field
 * the edit may not set (`role`, `email`, `emailVerified`, …) fails instead of being dropped.
 */
export const updateMeInputSchema = z
  .strictObject({
    displayName: displayNameSchema.optional(),
    bio: bioSchema.optional(),
    interests: interestsSchema.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to update' });

export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;
