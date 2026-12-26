import { BREEDS, DOG_SIZES, DOG_SOCIABILITY, TEMPERAMENTS } from '@pawmap/shared-types';
import { describe, expect, it } from 'vitest';

import {
  BREED_LABELS,
  dogAge,
  SIZE_LABELS,
  SOCIABILITY_LABELS,
  TEMPERAMENT_LABELS,
} from './dog-labels';

describe('dog labels', () => {
  it.each([
    ['breeds', BREEDS, BREED_LABELS],
    ['sizes', DOG_SIZES, SIZE_LABELS],
    ['sociability', DOG_SOCIABILITY, SOCIABILITY_LABELS],
    ['temperaments', TEMPERAMENTS, TEMPERAMENT_LABELS],
  ] as const)('names every shared %s value', (_name, values, labels) => {
    for (const value of values) {
      expect((labels as Record<string, string>)[value]).toMatch(/\S/);
    }
  });
});

describe('dogAge', () => {
  const today = new Date(2026, 11, 26);

  it.each([
    ['2023-12-26', '3 years'],
    ['2025-12-26', '1 year'],
    ['2025-12-27', '11 months'],
    ['2026-05-26', '7 months'],
    ['2026-11-26', '1 month'],
    ['2026-12-20', 'Under a month'],
    ['2026-12-26', 'Under a month'],
  ])('shows %s as "%s"', (birthDate, age) => {
    expect(dogAge(birthDate, today)).toBe(age);
  });

  it('shows nothing when the birth date is unknown', () => {
    expect(dogAge(null, today)).toBeNull();
  });

  it('treats a date after today (a time zone ahead of this one) as under a month', () => {
    expect(dogAge('2026-12-27', today)).toBe('Under a month');
  });
});
