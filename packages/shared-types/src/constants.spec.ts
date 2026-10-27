import { describe, expect, it } from 'vitest';

import {
  EMAIL_RESEND_COOLDOWN_S,
  FUZZ_MAX_M,
  FUZZ_MIN_M,
  GRAPHQL_MAX_COMPLEXITY,
  GRAPHQL_MAX_DEPTH,
  NEARBY_RADIUS_M,
  POSITION_MIN_INTERVAL_S,
  POSITION_STALE_AFTER_S,
  WALK_DEFAULT_DURATION_MIN,
  WALK_DURATIONS_MIN,
} from './constants.js';

describe('shared constants', () => {
  it('offers the default walk duration as one of the selectable durations', () => {
    expect(WALK_DURATIONS_MIN).toContain(WALK_DEFAULT_DURATION_MIN);
  });

  it('lists walk durations in strictly ascending order', () => {
    const sorted = [...WALK_DURATIONS_MIN].sort((a, b) => a - b);

    expect(WALK_DURATIONS_MIN).toEqual(sorted);
    expect(new Set(WALK_DURATIONS_MIN).size).toBe(WALK_DURATIONS_MIN.length);
  });

  it('fuzzes positions by a positive, non-empty range', () => {
    expect(FUZZ_MIN_M).toBeGreaterThan(0);
    expect(FUZZ_MIN_M).toBeLessThan(FUZZ_MAX_M);
  });

  it('keeps the fuzz offset well inside the nearby radius', () => {
    expect(FUZZ_MAX_M).toBeLessThan(NEARBY_RADIUS_M);
  });

  it('marks a walker stale only after several missed position updates', () => {
    expect(POSITION_STALE_AFTER_S).toBeGreaterThanOrEqual(POSITION_MIN_INTERVAL_S * 3);
  });

  it('uses positive integer limits for GraphQL depth, complexity and resend cooldown', () => {
    for (const limit of [GRAPHQL_MAX_DEPTH, GRAPHQL_MAX_COMPLEXITY, EMAIL_RESEND_COOLDOWN_S]) {
      expect(Number.isInteger(limit) && limit > 0).toBe(true);
    }
  });
});
