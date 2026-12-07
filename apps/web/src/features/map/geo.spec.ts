import { describe, expect, it } from 'vitest';

import { boundsAround, distanceMeters, offsetBy } from './geo';

const MARIENPLATZ = { latitude: 48.1374, longitude: 11.5755 };

describe('offsetBy', () => {
  it('moves north by the given metres', () => {
    const moved = offsetBy(MARIENPLATZ, { east: 0, north: 500 });

    expect(moved.longitude).toBe(MARIENPLATZ.longitude);
    expect(distanceMeters(MARIENPLATZ, moved)).toBeCloseTo(500, 0);
  });

  it('moves east by the given metres, correcting for latitude', () => {
    const moved = offsetBy(MARIENPLATZ, { east: 300, north: 0 });

    expect(moved.latitude).toBe(MARIENPLATZ.latitude);
    expect(distanceMeters(MARIENPLATZ, moved)).toBeCloseTo(300, 0);
  });

  it('returns a new point and leaves the origin untouched', () => {
    const origin = { ...MARIENPLATZ };

    offsetBy(origin, { east: 10, north: 10 });

    expect(origin).toEqual(MARIENPLATZ);
  });
});

describe('boundsAround', () => {
  it('returns the smallest box around every point as [[west, south], [east, north]]', () => {
    const points = [
      { latitude: 48.1, longitude: 11.6 },
      { latitude: 48.2, longitude: 11.5 },
      { latitude: 48.15, longitude: 11.7 },
    ];

    expect(boundsAround(points)).toEqual([
      [11.5, 48.1],
      [11.7, 48.2],
    ]);
  });

  it('is a zero-size box for a single point', () => {
    expect(boundsAround([MARIENPLATZ])).toEqual([
      [MARIENPLATZ.longitude, MARIENPLATZ.latitude],
      [MARIENPLATZ.longitude, MARIENPLATZ.latitude],
    ]);
  });
});

describe('distanceMeters', () => {
  it('is zero for the same point', () => {
    expect(distanceMeters(MARIENPLATZ, MARIENPLATZ)).toBe(0);
  });

  it('measures Marienplatz to the Frauenkirche as about 190 m', () => {
    const frauenkirche = { latitude: 48.1386, longitude: 11.5733 };

    expect(distanceMeters(MARIENPLATZ, frauenkirche)).toBeGreaterThan(180);
    expect(distanceMeters(MARIENPLATZ, frauenkirche)).toBeLessThan(220);
  });
});
