import { z } from 'zod';

import { type LatLng } from './geo';

/** `localStorage` key of the position the map last found, so the next visit opens near it. */
export const LAST_POSITION_KEY = 'pawmap-last-position';

/** Two decimals is about 1 km: enough to open the map nearby, too coarse to pin a home. */
const SAVED_DECIMALS = 2;
const SCALE = 10 ** SAVED_DECIMALS;

const lastPositionSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const round = (degrees: number): number => Math.round(degrees * SCALE) / SCALE;

/**
 * The rounded last position, or `null` when none was saved, the value is not ours, or the
 * browser refuses storage (private windows, blocked site data). It never leaves the browser.
 */
export function readLastPosition(): LatLng | null {
  try {
    const stored = localStorage.getItem(LAST_POSITION_KEY);
    if (stored === null) {
      return null;
    }
    const parsed = lastPositionSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Saves the position rounded to {@link SAVED_DECIMALS} decimals; a refused write is ignored. */
export function saveLastPosition({ latitude, longitude }: LatLng): void {
  try {
    localStorage.setItem(
      LAST_POSITION_KEY,
      JSON.stringify({ latitude: round(latitude), longitude: round(longitude) }),
    );
  } catch {
    // Storage is a convenience: without it the map opens on the default place next time.
  }
}
