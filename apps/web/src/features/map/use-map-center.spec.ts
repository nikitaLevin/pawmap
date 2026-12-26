import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEMO_LOCATIONS, FALLBACK_LOCATION } from '@/config/map';

import { readLastPosition, saveLastPosition } from './last-position';
import { LOCATE_GIVE_UP_MS, useMapCenter } from './use-map-center';

type Success = (position: GeolocationPosition) => void;
type Failure = (error: GeolocationPositionError) => void;

const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;

/** A controllable `navigator.geolocation`: the test decides when and how it answers. */
function stubGeolocation() {
  const pending: { success?: Success; failure?: Failure } = {};
  const getCurrentPosition = vi.fn((success: Success, failure: Failure) => {
    pending.success = success;
    pending.failure = failure;
  });
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
  return {
    getCurrentPosition,
    succeed: (latitude: number, longitude: number) => {
      act(() => pending.success?.({ coords: { latitude, longitude } } as GeolocationPosition));
    },
    fail: (code: number) => {
      act(() => pending.failure?.({ code } as GeolocationPositionError));
    },
  };
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation');
  localStorage.clear();
  vi.useRealTimers();
});

describe('useMapCenter', () => {
  it('in demo mode centres on the demo place and never asks for the position', () => {
    const geolocation = stubGeolocation();

    const { result } = renderHook(() => useMapCenter(DEMO_LOCATIONS.munich));

    expect(result.current[0]).toEqual({
      status: 'demo',
      center: DEMO_LOCATIONS.munich,
      you: DEMO_LOCATIONS.munich,
    });
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('while locating, centres on the default place when no position was saved', () => {
    stubGeolocation();

    const { result } = renderHook(() => useMapCenter(null));

    expect(result.current[0]).toEqual({
      status: 'locating',
      center: FALLBACK_LOCATION,
      you: null,
      slow: false,
    });
  });

  it('while locating, centres on the last saved position, without a "you" marker', () => {
    saveLastPosition({ latitude: 48.21, longitude: 16.37 });
    stubGeolocation();

    const { result } = renderHook(() => useMapCenter(null));

    expect(result.current[0]).toMatchObject({
      status: 'locating',
      center: { latitude: 48.21, longitude: 16.37 },
      you: null,
    });
  });

  it('saves the new position, rounded, for the next visit', () => {
    const geolocation = stubGeolocation();
    renderHook(() => useMapCenter(null));

    geolocation.succeed(52.516_789, 13.377_712);

    expect(readLastPosition()).toEqual({ latitude: 52.52, longitude: 13.38 });
  });

  it(`marks locating as slow after ${String(LOCATE_GIVE_UP_MS)} ms without an answer`, () => {
    vi.useFakeTimers();
    stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));

    act(() => {
      vi.advanceTimersByTime(LOCATE_GIVE_UP_MS - 1);
    });
    expect(result.current[0]).toMatchObject({ status: 'locating', slow: false });
    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(result.current[0]).toMatchObject({ status: 'locating', slow: true });
  });

  it('still takes a position that arrives after locating turned slow', () => {
    vi.useFakeTimers();
    const geolocation = stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));
    act(() => {
      vi.advanceTimersByTime(LOCATE_GIVE_UP_MS);
    });

    geolocation.succeed(52.52, 13.405);

    expect(result.current[0]).toMatchObject({ status: 'located' });
  });

  it('gives up waiting after about 8 s', () => {
    expect(LOCATE_GIVE_UP_MS).toBe(8_000);
  });

  it('waits for the browser position, then centres on it', () => {
    const geolocation = stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));
    expect(result.current[0].status).toBe('locating');

    geolocation.succeed(52.52, 13.405);

    const you = { latitude: 52.52, longitude: 13.405 };
    expect(result.current[0]).toEqual({ status: 'located', center: you, you });
  });

  it('falls back to the default place without a "you" marker when permission is denied', () => {
    const geolocation = stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));

    geolocation.fail(PERMISSION_DENIED);

    expect(result.current[0]).toEqual({
      status: 'unavailable',
      reason: 'denied',
      center: FALLBACK_LOCATION,
      you: null,
    });
  });

  it('falls back when the position cannot be found', () => {
    const geolocation = stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));

    geolocation.fail(POSITION_UNAVAILABLE);

    expect(result.current[0]).toMatchObject({ status: 'unavailable', reason: 'unavailable' });
  });

  it('falls back at once when the browser has no geolocation', () => {
    const { result } = renderHook(() => useMapCenter(null));

    expect(result.current[0]).toMatchObject({ status: 'unavailable', reason: 'unsupported' });
  });

  it('lets the owner stop waiting and use the default place (an ignored prompt never answers)', () => {
    stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));

    act(() => {
      result.current[1]();
    });

    expect(result.current[0]).toEqual({
      status: 'unavailable',
      reason: 'skipped',
      center: FALLBACK_LOCATION,
      you: null,
    });
  });

  it('ignores a position that arrives after the owner chose the default place', () => {
    const geolocation = stubGeolocation();
    const { result } = renderHook(() => useMapCenter(null));
    act(() => {
      result.current[1]();
    });

    geolocation.succeed(52.52, 13.405);

    expect(result.current[0]).toMatchObject({ status: 'unavailable', reason: 'skipped' });
  });

  it('asks with a timeout, so a silent browser cannot keep the map locating forever', () => {
    const geolocation = stubGeolocation();

    renderHook(() => useMapCenter(null));

    expect(geolocation.getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ timeout: expect.any(Number) as number }),
    );
  });
});
