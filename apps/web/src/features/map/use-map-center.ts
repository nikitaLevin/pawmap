'use client';

import { useCallback, useEffect, useState } from 'react';

import { FALLBACK_LOCATION, type MapLocation } from '@/config/map';

import { type LatLng } from './geo';

/** Why the map shows the fallback place; `skipped`: the owner chose not to wait for a position. */
export type LocationProblem = 'denied' | 'unavailable' | 'unsupported' | 'skipped';

export type MapCenter =
  | { readonly status: 'demo'; readonly center: LatLng; readonly you: LatLng }
  | { readonly status: 'locating'; readonly center: LatLng; readonly you: null }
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
  return { status: 'locating', center: FALLBACK_LOCATION, you: null };
}

/**
 * Where the map opens, and a way to stop waiting for the position: Chrome starts the timeout
 * only once permission is granted, so an ignored prompt would keep the map locating forever.
 * The browser position stays in this component's state only: nothing is sent to the API,
 * stored or logged (PLAN §1.2). `?demo=` skips geolocation entirely.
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
    return () => {
      active = false;
    };
  }, [isLocating]);

  const skipLocating = useCallback(() => {
    setState((current) => (current.status === 'locating' ? unavailable('skipped') : current));
  }, []);

  return [state, skipLocating];
}
