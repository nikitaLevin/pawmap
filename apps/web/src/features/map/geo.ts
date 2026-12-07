/** A point on the map; kept in the browser only (PLAN §1.2), never sent or logged. */
export interface LatLng {
  readonly latitude: number;
  readonly longitude: number;
}

interface MetreOffset {
  readonly east: number;
  readonly north: number;
}

const EARTH_RADIUS_M = 6_371_000;
const METRES_PER_DEGREE_LATITUDE = (Math.PI * EARTH_RADIUS_M) / 180;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** The point `east` / `north` metres away (flat-earth approximation, exact enough within a few km). */
export function offsetBy(origin: LatLng, { east, north }: MetreOffset): LatLng {
  const metresPerDegreeLongitude =
    METRES_PER_DEGREE_LATITUDE * Math.cos(toRadians(origin.latitude));
  return {
    latitude: origin.latitude + north / METRES_PER_DEGREE_LATITUDE,
    longitude: origin.longitude + east / metresPerDegreeLongitude,
  };
}

export type Bounds = [[number, number], [number, number]];

/** The smallest box around every point, as MapLibre's [[west, south], [east, north]]. */
export function boundsAround(points: readonly LatLng[]): Bounds {
  const longitudes = points.map((point) => point.longitude);
  const latitudes = points.map((point) => point.latitude);
  return [
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ];
}

/** Great-circle distance (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}
