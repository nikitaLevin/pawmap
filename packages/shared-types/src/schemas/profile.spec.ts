import { describe, expect, it } from 'vitest';

import { BIO_MAX, DISPLAY_NAME_MAX, INTERESTS_MAX } from '../constants.js';
import { INTERESTS } from '../enums.js';
import { updateMeInputSchema } from './profile.js';

describe('updateMeInputSchema', () => {
  it('accepts a patch with every editable field and trims the text', () => {
    const parsed = updateMeInputSchema.parse({
      displayName: '  Alex  ',
      bio: '  Two dogs, early walks.  ',
      interests: ['hiking', 'training'],
    });

    expect(parsed).toEqual({
      displayName: 'Alex',
      bio: 'Two dogs, early walks.',
      interests: ['hiking', 'training'],
    });
  });

  it('accepts a patch with a single field', () => {
    expect(updateMeInputSchema.parse({ bio: 'Hi' })).toEqual({ bio: 'Hi' });
  });

  it('clears the bio when it is null or blank', () => {
    expect(updateMeInputSchema.parse({ bio: null })).toEqual({ bio: null });
    expect(updateMeInputSchema.parse({ bio: '   ' })).toEqual({ bio: null });
  });

  it('rejects an empty patch, which would change nothing', () => {
    expect(updateMeInputSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    ['role', 'admin'],
    ['email', 'evil@example.com'],
    ['emailVerified', true],
    ['isDemo', false],
    ['unknownField', 'x'],
  ])('rejects the field %s, which the profile edit may not set', (key, value) => {
    const result = updateMeInputSchema.safeParse({ displayName: 'Alex', [key]: value });

    expect(result.success).toBe(false);
  });

  it('rejects a display name over the maximum', () => {
    const result = updateMeInputSchema.safeParse({ displayName: 'x'.repeat(DISPLAY_NAME_MAX + 1) });

    expect(result.success).toBe(false);
  });

  it('rejects a blank display name', () => {
    expect(updateMeInputSchema.safeParse({ displayName: '   ' }).success).toBe(false);
  });

  it('accepts a bio of exactly the maximum length and rejects one character more', () => {
    expect(updateMeInputSchema.safeParse({ bio: 'x'.repeat(BIO_MAX) }).success).toBe(true);
    expect(updateMeInputSchema.safeParse({ bio: 'x'.repeat(BIO_MAX + 1) }).success).toBe(false);
  });

  it('rejects an interest that is not on the shared list', () => {
    expect(updateMeInputSchema.safeParse({ interests: ['skydiving'] }).success).toBe(false);
  });

  it('rejects duplicate interests', () => {
    expect(updateMeInputSchema.safeParse({ interests: ['hiking', 'hiking'] }).success).toBe(false);
  });

  it('accepts the maximum number of interests and rejects one more', () => {
    const atMax = INTERESTS.slice(0, INTERESTS_MAX);
    const overMax = INTERESTS.slice(0, INTERESTS_MAX + 1);

    expect(updateMeInputSchema.safeParse({ interests: atMax }).success).toBe(true);
    expect(updateMeInputSchema.safeParse({ interests: overMax }).success).toBe(false);
  });

  it('accepts an empty interest list, which clears them', () => {
    expect(updateMeInputSchema.parse({ interests: [] })).toEqual({ interests: [] });
  });

  it('rejects null for a field that cannot be cleared', () => {
    expect(updateMeInputSchema.safeParse({ displayName: null }).success).toBe(false);
    expect(updateMeInputSchema.safeParse({ interests: null }).success).toBe(false);
  });
});

describe('text fields reject characters that break storage or spoof text', () => {
  it.each([
    ['a NUL byte, which Postgres refuses in text', 'Al\u0000ex'],
    ['a control character', 'Al\u0007ex'],
    ['a right-to-left override, which reverses how the name reads', 'Alex\u202Egnp.exe'],
    ['a bidi isolate', '\u2066Alex'],
  ])('rejects %s in the display name', (_case, displayName) => {
    expect(updateMeInputSchema.safeParse({ displayName }).success).toBe(false);
  });

  it('rejects a line break in the display name', () => {
    expect(updateMeInputSchema.safeParse({ displayName: 'Al\nex' }).success).toBe(false);
  });

  it.each([
    ['a NUL byte', 'Hi\u0000'],
    ['a control character', 'Hi\u001B[31m'],
    ['a right-to-left override', 'Hi \u202E'],
  ])('rejects %s in the bio', (_case, bio) => {
    expect(updateMeInputSchema.safeParse({ bio }).success).toBe(false);
  });

  it('keeps line breaks and tabs in the bio, which are ordinary text', () => {
    expect(updateMeInputSchema.parse({ bio: 'Two dogs.\n\tEarly walks.' })).toEqual({
      bio: 'Two dogs.\n\tEarly walks.',
    });
  });

  it('keeps emoji and non-Latin scripts', () => {
    expect(updateMeInputSchema.parse({ displayName: 'Ёжик 🐕', bio: 'مرحبا' })).toEqual({
      displayName: 'Ёжик 🐕',
      bio: 'مرحبا',
    });
  });
});

describe('INTERESTS', () => {
  it('has more entries than a user may pick, so the limit is meaningful', () => {
    expect(INTERESTS.length).toBeGreaterThan(INTERESTS_MAX);
  });

  it('has unique snake_case values', () => {
    expect(new Set(INTERESTS).size).toBe(INTERESTS.length);
    INTERESTS.forEach((interest) => {
      expect(interest).toMatch(/^[a-z]+(?:_[a-z]+)*$/);
    });
  });
});
