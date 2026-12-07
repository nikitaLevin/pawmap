import { describe, expect, it } from 'vitest';

import { DEMO_LOCATIONS, MAP_TILE_ORIGIN, mapStyleUrl, parseDemoLocation } from './map';

describe('mapStyleUrl', () => {
  it('uses the light OpenFreeMap style for the light theme', () => {
    expect(mapStyleUrl('light')).toBe(`${MAP_TILE_ORIGIN}/styles/positron`);
  });

  it('uses the dark OpenFreeMap style for the dark theme', () => {
    expect(mapStyleUrl('dark')).toBe(`${MAP_TILE_ORIGIN}/styles/dark`);
  });

  it('falls back to the light style before the theme is known', () => {
    expect(mapStyleUrl(undefined)).toBe(mapStyleUrl('light'));
  });
});

describe('parseDemoLocation', () => {
  it('returns Munich (Marienplatz) for ?demo=munich', () => {
    expect(parseDemoLocation('munich')).toBe(DEMO_LOCATIONS.munich);
    expect(DEMO_LOCATIONS.munich.latitude).toBeCloseTo(48.137, 2);
    expect(DEMO_LOCATIONS.munich.longitude).toBeCloseTo(11.576, 2);
  });

  it.each([null, '', 'berlin', 'MUNICH', 'toString', '__proto__'])(
    'ignores an unknown value: %s',
    (value) => {
      expect(parseDemoLocation(value)).toBeNull();
    },
  );
});
