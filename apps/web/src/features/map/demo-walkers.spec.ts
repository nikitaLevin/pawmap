import { describe, expect, it } from 'vitest';

import {
  DEMO_SEED,
  DEMO_WALKERS,
  MAX_RADIUS_M,
  MIN_RADIUS_M,
  MIN_SEPARATION_M,
  placeWalkers,
} from './demo-walkers';
import { distanceMeters } from './geo';

const MARIENPLATZ = { latitude: 48.1374, longitude: 11.5755 };
const SEEDS = Array.from({ length: 50 }, (_, index) => index + 1);

describe('DEMO_WALKERS', () => {
  it('has 8 to 12 owners with unique ids', () => {
    const ids = new Set(DEMO_WALKERS.map((walker) => walker.id));

    expect(DEMO_WALKERS.length).toBeGreaterThanOrEqual(8);
    expect(DEMO_WALKERS.length).toBeLessThanOrEqual(12);
    expect(ids.size).toBe(DEMO_WALKERS.length);
  });

  it('gives every dog a name, breed, local avatar and walking time', () => {
    for (const walker of DEMO_WALKERS) {
      expect(walker.dog.name).not.toBe('');
      expect(walker.dog.breed).not.toBe('');
      expect(walker.dog.avatarUrl).toMatch(/^\/demo\/dogs\/[a-z-]+\.svg$/);
      expect(walker.owner.name).not.toBe('');
      expect(Number.isInteger(walker.walkingForMin) && walker.walkingForMin > 0).toBe(true);
    }
  });
});

describe('placeWalkers', () => {
  it('places every walker once', () => {
    const placed = placeWalkers(MARIENPLATZ, DEMO_WALKERS);

    expect(placed.map((entry) => entry.walker)).toEqual(DEMO_WALKERS);
  });

  it.each(SEEDS)('keeps everyone within the walking radius (seed %i)', (seed) => {
    for (const { position } of placeWalkers(MARIENPLATZ, DEMO_WALKERS, seed)) {
      const distance = distanceMeters(MARIENPLATZ, position);
      expect(distance).toBeGreaterThanOrEqual(MIN_RADIUS_M - 1);
      expect(distance).toBeLessThanOrEqual(MAX_RADIUS_M + 1);
    }
  });

  it.each(SEEDS)('keeps markers apart so none overlap (seed %i)', (seed) => {
    const positions = placeWalkers(MARIENPLATZ, DEMO_WALKERS, seed).map((p) => p.position);

    for (const [index, a] of positions.entries()) {
      for (const b of positions.slice(index + 1)) {
        expect(distanceMeters(a, b)).toBeGreaterThanOrEqual(MIN_SEPARATION_M);
      }
    }
  });

  it('is deterministic for a seed, so screenshots and tests are stable', () => {
    expect(placeWalkers(MARIENPLATZ, DEMO_WALKERS, DEMO_SEED)).toEqual(
      placeWalkers(MARIENPLATZ, DEMO_WALKERS, DEMO_SEED),
    );
  });

  it('jitters: another seed gives other positions', () => {
    const first = placeWalkers(MARIENPLATZ, DEMO_WALKERS, 1)[0]?.position;
    const second = placeWalkers(MARIENPLATZ, DEMO_WALKERS, 2)[0]?.position;

    expect(first).not.toEqual(second);
  });

  it('follows the centre it is given', () => {
    const berlin = { latitude: 52.52, longitude: 13.405 };

    for (const { position } of placeWalkers(berlin, DEMO_WALKERS)) {
      expect(distanceMeters(berlin, position)).toBeLessThanOrEqual(MAX_RADIUS_M + 1);
    }
  });
});
