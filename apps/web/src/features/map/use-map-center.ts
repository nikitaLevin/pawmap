'use client';

import { useCallback, useEffect, useState } from 'react';

import { FALLBACK_LOCATION, type MapLocation } from '@/config/map';

import { type LatLng } from './geo';
import { readLastPosition, saveLastPosition } from './last-position';

/** Why the map shows the fallback place; `skipped`: the owner chose not to wait for a position. */
export type LocationProblem = 'denied' | 'unavailable' | 'unsupported' | 'skipped';

export type MapCenter =
  | { readonly status: 'demo'; readonly center: LatLng; readonly you: LatLng }
  | {
      readonly status: 'locating';
      readonly center: LatLng;
      readonly you: null;
      /** No answer within {@link LOCATE_GIVE_UP_MS}: offer the default place instead. */
      readonly slow: boolean;
    }
  | { readonly status: 'located'; readonly center: LatLng; readonly you: LatLng }
  | {
      readonly status: 'unavailable';
      readonly reason: LocationProblem;
      readonly center: LatLng;
      readonly you: null;
    };

/** One fix is enough for the preview; step 18 adds `watchPosition` and the heartbeat. */
const POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 60_000,
};

const PERMISSION_DENIED = 1;

/**
 * How long the map waits for a first fix before it offers the default place. An ignored
 * permission prompt never answers (Chrome starts its own timeout only after permission).
 */
export const LOCATE_GIVE_UP_MS = 8_000;

function unavailable(reason: LocationProblem): MapCenter {
  return { status: 'unavailable', reason, center: FALLBACK_LOCATION, you: null };
}

function initialCenter(demo: MapLocation | null): MapCenter {
  if (demo !== null) {
    return { status: 'demo', center: demo, you: demo };
  }
  // The `(app)` area renders in the browser only (behind AuthGate), so `navigator` is the real one.
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return unavailable('unsupported');
  }
  return {
    status: 'locating',
    center: readLastPosition() ?? FALLBACK_LOCATION,
    you: null,
    slow: false,
  };
}

/**
 * Where the map is centred, and a way to stop waiting for the position. While locating, the
 * map opens on the last saved position (rounded to about 1 km, browser storage only) or the
 * default place; after {@link LOCATE_GIVE_UP_MS} without a fix the state turns `slow`, so the
 * screen can offer the default place. The position is never sent to the API or logged
 * (PLAN §1.2). `?demo=` skips geolocation entirely.
 */
export function useMapCenter(demo: MapLocation | null): readonly [MapCenter, () => void] {
  const [state, setState] = useState(() => initialCenter(demo));
  const isLocating = state.status === 'locating';

  useEffect(() => {
    if (!isLocating) {
      return;
    }
    let active = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (active) {
          const you = { latitude: coords.latitude, longitude: coords.longitude };
          saveLastPosition(you);
          setState({ status: 'located', center: you, you });
        }
      },
      (error) => {
        if (active) {
          setState(unavailable(error.code === PERMISSION_DENIED ? 'denied' : 'unavailable'));
        }
      },
      POSITION_OPTIONS,
    );
    const giveUp = setTimeout(() => {
      setState((current) => (current.status === 'locating' ? { ...current, slow: true } : current));
    }, LOCATE_GIVE_UP_MS);
    return () => {
      active = false;
      clearTimeout(giveUp);
    };
  }, [isLocating]);

  const skipLocating = useCallback(() => {
    setState((current) => (current.status === 'locating' ? unavailable('skipped') : current));
  }, []);

  return [state, skipLocating];
}
