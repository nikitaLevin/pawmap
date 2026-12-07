/**
 * Map settings (PLAN §7). OpenFreeMap serves the style, vector tiles, glyphs and sprites from
 * one origin without an API key, so the CSP opens to exactly this origin (`config/http.ts`).
 */
export const MAP_TILE_ORIGIN = 'https://tiles.openfreemap.org';

export type MapTheme = 'light' | 'dark';

const MAP_STYLES: Readonly<Record<MapTheme, string>> = {
  light: `${MAP_TILE_ORIGIN}/styles/positron`,
  dark: `${MAP_TILE_ORIGIN}/styles/dark`,
};

/** The style for next-themes' `resolvedTheme`, which is undefined until the browser knows it. */
export function mapStyleUrl(resolvedTheme: string | undefined): string {
  return resolvedTheme === 'dark' ? MAP_STYLES.dark : MAP_STYLES.light;
}

export interface MapLocation {
  readonly latitude: number;
  readonly longitude: number;
  readonly label: string;
}

/**
 * Fixed places for `?demo=` (screenshots, demos): real geolocation is never asked for. Munich is
 * ~100 m south-east of Marienplatz, so the "you" dot does not sit on the map's "Munich" label.
 */
export const DEMO_LOCATIONS = {
  munich: { latitude: 48.1366, longitude: 11.5764, label: 'Munich' },
} as const satisfies Record<string, MapLocation>;

type DemoLocationName = keyof typeof DEMO_LOCATIONS;

/** Where the map opens when the browser gives no position (denied, unsupported, timed out). */
export const FALLBACK_LOCATION: MapLocation = DEMO_LOCATIONS.munich;

function isDemoLocationName(value: string): value is DemoLocationName {
  return Object.hasOwn(DEMO_LOCATIONS, value);
}

/** The `?demo=` value as a known place; anything else means a normal (non-demo) visit. */
export function parseDemoLocation(value: string | null): MapLocation | null {
  return value !== null && isDemoLocationName(value) ? DEMO_LOCATIONS[value] : null;
}
