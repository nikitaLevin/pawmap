import { z } from 'zod';

import {
  DOG_AGE_MAX_YEARS,
  DOG_NAME_MAX,
  DOGS_PER_OWNER_MAX,
  TEMPERAMENTS_MAX,
} from '../constants.js';
import { BREEDS, DOG_SIZES, DOG_SOCIABILITY, TEMPERAMENTS } from '../enums.js';
import { FORBIDDEN_CHARACTERS_MESSAGE, isSingleLineText } from './text.js';

/** A dog id argument (`updateDog`, `deleteDog`): a UUID, so a malformed id never reaches SQL. */
export const dogIdSchema = z.uuid();

/** The latest UTC offset on earth (Kiribati): "today" there is the latest possible today. */
const LATEST_UTC_OFFSET_MS = 14 * 60 * 60 * 1_000;
/** An opaque cursor is short; anything longer is not one of ours. */
const CURSOR_MAX = 200;

/** `YYYY-MM-DD` of the given instant in UTC+14. */
function latestToday(now: Date): string {
  return new Date(now.getTime() + LATEST_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

function yearsBefore(day: string, years: number): string {
  const year = Number(day.slice(0, 4)) - years;
  return `${String(year).padStart(4, '0')}${day.slice(4)}`;
}

/**
 * A calendar date (`YYYY-MM-DD`, as `z.iso.date` checks: real days only), or `null` when the
 * owner does not know it. Not after today in any time zone, so an owner anywhere can enter a
 * puppy born today, and not more than {@link DOG_AGE_MAX_YEARS} years ago. ISO dates compare
 * correctly as strings. The messages are written for people: forms show them as they are,
 * and the API returns them in `BAD_USER_INPUT`.
 */
export const dogBirthDateSchema = z.iso
  .date()
  .refine((day) => day <= latestToday(new Date()), {
    message: 'A birth date can’t be in the future.',
  })
  .refine((day) => day >= yearsBefore(latestToday(new Date()), DOG_AGE_MAX_YEARS), {
    message: `Enter a birth date within the last ${String(DOG_AGE_MAX_YEARS)} years.`,
  })
  .nullable();

/** One line of visible text; see text.ts for what is refused. */
export const dogNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(DOG_NAME_MAX)
  .refine(isSingleLineText, { message: FORBIDDEN_CHARACTERS_MESSAGE });

/** Picked from the shared list, at most {@link TEMPERAMENTS_MAX}, each once. */
export const temperamentSchema = z
  .array(z.enum(TEMPERAMENTS))
  .max(TEMPERAMENTS_MAX)
  .refine((tags) => new Set(tags).size === tags.length, {
    message: 'Each temperament can be picked once',
  });

const dogFields = {
  name: dogNameSchema,
  breed: z.enum(BREEDS),
  birthDate: dogBirthDateSchema,
  size: z.enum(DOG_SIZES),
  temperament: temperamentSchema,
  sociability: z.enum(DOG_SOCIABILITY),
};

/**
 * GraphQL `createDog(input)`. Strict, so a field the owner may not set (`ownerId`, `photoKey`,
 * …) fails instead of being dropped. The photo arrives through its own upload (step 11).
 */
export const createDogInputSchema = z.strictObject({
  ...dogFields,
  birthDate: dogFields.birthDate.default(null),
  temperament: dogFields.temperament.default([]),
});

export type CreateDogInput = z.infer<typeof createDogInputSchema>;

/** GraphQL `updateDog(id, input)`: a strict partial patch; only the birth date can be cleared. */
export const updateDogInputSchema = z
  .strictObject({
    name: dogFields.name.optional(),
    breed: dogFields.breed.optional(),
    birthDate: dogFields.birthDate.optional(),
    size: dogFields.size.optional(),
    temperament: dogFields.temperament.optional(),
    sociability: dogFields.sociability.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to update' });

export type UpdateDogInput = z.infer<typeof updateDogInputSchema>;

/**
 * `myDogs(first, after)`. `after` is the opaque `nextCursor` of the previous page; only the
 * API can read it. One page can hold every dog an owner may have.
 */
export const dogPageArgsSchema = z.strictObject({
  first: z.int().min(1).max(DOGS_PER_OWNER_MAX).default(DOGS_PER_OWNER_MAX),
  after: z.string().min(1).max(CURSOR_MAX).nullish(),
});

export type DogPageArgs = z.infer<typeof dogPageArgsSchema>;
