import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DOG_AGE_MAX_YEARS,
  DOG_BREED_MAX,
  DOG_NAME_MAX,
  DOGS_PER_OWNER_MAX,
  TEMPERAMENTS_MAX,
} from '../constants.js';
import { BREEDS, DOG_SIZES, DOG_SOCIABILITY, TEMPERAMENTS } from '../enums.js';
import {
  createDogInputSchema,
  dogBirthDateSchema,
  dogIdSchema,
  dogPageArgsSchema,
  updateDogInputSchema,
} from './dog.js';

const VALID_DOG = {
  name: 'Biscuit',
  breed: 'beagle',
  birthDate: '2021-04-02',
  size: 'medium',
  temperament: ['playful', 'curious'],
  sociability: 'friendly',
} as const;

describe('dog enums', () => {
  it('include "mixed" and "other" so every dog has a breed', () => {
    expect(BREEDS).toContain('mixed');
    expect(BREEDS).toContain('other');
  });

  it.each([
    ['BREEDS', BREEDS],
    ['DOG_SIZES', DOG_SIZES],
    ['DOG_SOCIABILITY', DOG_SOCIABILITY],
    ['TEMPERAMENTS', TEMPERAMENTS],
  ])('%s has unique snake_case values that fit the column', (_name, values) => {
    expect(new Set(values).size).toBe(values.length);
    for (const value of values) {
      expect(value).toMatch(/^[a-z]+(?:_[a-z]+)*$/);
      expect(value.length).toBeLessThanOrEqual(DOG_BREED_MAX);
    }
  });

  it('matches the Postgres enums of PLAN §4', () => {
    expect(DOG_SIZES).toEqual(['small', 'medium', 'large', 'giant']);
    expect(DOG_SOCIABILITY).toEqual(['friendly', 'selective', 'not_friendly']);
  });
});

describe('dogBirthDateSchema', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 10:00 UTC on 2026-12-26: already the 27th in UTC+14 (Kiribati).
    vi.setSystemTime(new Date('2026-12-26T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a past calendar date', () => {
    expect(dogBirthDateSchema.parse('2020-02-29')).toBe('2020-02-29');
  });

  it('accepts null (birth date unknown)', () => {
    expect(dogBirthDateSchema.parse(null)).toBeNull();
  });

  it('accepts today anywhere on earth, so a puppy born today in UTC+14 can be added', () => {
    expect(dogBirthDateSchema.parse('2026-12-27')).toBe('2026-12-27');
  });

  it('refuses a date in the future in every time zone, saying so in words a form can show', () => {
    const result = dogBirthDateSchema.safeParse('2026-12-28');

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'A birth date can’t be in the future.',
    ]);
  });

  it(`refuses a date more than ${String(DOG_AGE_MAX_YEARS)} years ago`, () => {
    expect(dogBirthDateSchema.safeParse('1990-01-01').error?.issues[0]?.message).toBe(
      `Enter a birth date within the last ${String(DOG_AGE_MAX_YEARS)} years.`,
    );
  });

  it.each([
    ['not a date', 'yesterday'],
    ['an impossible day', '2021-02-30'],
    ['a date with a time', '2021-04-02T00:00:00Z'],
    ['an unpadded date', '2021-4-2'],
    ['a number', 20_210_402],
  ])('refuses %s', (_case, value) => {
    expect(dogBirthDateSchema.safeParse(value).success).toBe(false);
  });
});

describe('createDogInputSchema', () => {
  it('accepts a complete dog and trims the name', () => {
    expect(createDogInputSchema.parse({ ...VALID_DOG, name: '  Biscuit  ' })).toEqual(VALID_DOG);
  });

  it('defaults temperament to none and birth date to unknown', () => {
    const { name, breed, size, sociability } = VALID_DOG;

    expect(createDogInputSchema.parse({ name, breed, size, sociability })).toEqual({
      name,
      breed,
      size,
      sociability,
      temperament: [],
      birthDate: null,
    });
  });

  it.each([
    ['a blank name', { name: '   ' }],
    [`a name over ${String(DOG_NAME_MAX)} characters`, { name: 'x'.repeat(DOG_NAME_MAX + 1) }],
    ['a control character in the name', { name: 'Bis\u0000cuit' }],
    ['a right-to-left override in the name', { name: 'Biscuit‮' }],
    ['a breed not on the list', { breed: 'wolf' }],
    ['a size not on the list', { size: 'huge' }],
    ['a sociability not on the list', { sociability: 'shy' }],
    ['a temperament not on the list', { temperament: ['grumpy'] }],
    ['a repeated temperament', { temperament: ['calm', 'calm'] }],
    [
      `more than ${String(TEMPERAMENTS_MAX)} temperaments`,
      { temperament: TEMPERAMENTS.slice(0, TEMPERAMENTS_MAX + 1) },
    ],
    ['an unknown field', { ownerId: '0190a5e8-0000-7000-8000-000000000000' }],
    ['a photo key (photos arrive through the upload endpoint)', { photoKey: 'x' }],
  ])('refuses %s', (_case, change) => {
    expect(createDogInputSchema.safeParse({ ...VALID_DOG, ...change }).success).toBe(false);
  });

  it.each(['name', 'breed', 'size', 'sociability'] as const)('requires %s', (field) => {
    const { [field]: _omitted, ...rest } = VALID_DOG;

    expect(createDogInputSchema.safeParse(rest).success).toBe(false);
  });
});

describe('updateDogInputSchema', () => {
  it('accepts a patch with one field', () => {
    expect(updateDogInputSchema.parse({ size: 'large' })).toEqual({ size: 'large' });
  });

  it('can clear the birth date', () => {
    expect(updateDogInputSchema.parse({ birthDate: null })).toEqual({ birthDate: null });
  });

  it.each([
    ['an empty patch', {}],
    ['a null name', { name: null }],
    ['a null size', { size: null }],
    ['an unknown field', { ownerId: 'x' }],
  ])('refuses %s', (_case, patch) => {
    expect(updateDogInputSchema.safeParse(patch).success).toBe(false);
  });
});

describe('dogPageArgsSchema', () => {
  it(`defaults to the first ${String(DOGS_PER_OWNER_MAX)} dogs`, () => {
    expect(dogPageArgsSchema.parse({})).toEqual({ first: DOGS_PER_OWNER_MAX });
  });

  it('keeps a cursor as an opaque string', () => {
    expect(dogPageArgsSchema.parse({ first: 2, after: 'abc' })).toEqual({ first: 2, after: 'abc' });
  });

  it.each([
    ['zero', { first: 0 }],
    ['more than one owner can have', { first: DOGS_PER_OWNER_MAX + 1 }],
    ['a fraction', { first: 1.5 }],
    ['an empty cursor', { after: '' }],
    ['an overlong cursor', { after: 'x'.repeat(201) }],
  ])('refuses %s', (_case, args) => {
    expect(dogPageArgsSchema.safeParse(args).success).toBe(false);
  });
});

describe('dogIdSchema', () => {
  it('accepts a UUID and refuses anything else', () => {
    expect(dogIdSchema.safeParse('0190a5e8-0000-7000-8000-000000000001').success).toBe(true);
    expect(dogIdSchema.safeParse("1' OR '1'='1").success).toBe(false);
  });
});
