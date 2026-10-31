/** Shared by every tab of the origin, so only one tab presents the refresh cookie at a time. */
export const REFRESH_LOCK_NAME = 'pawmap-refresh';

/** The part of the browser's `LockManager` the coordinator needs. */
export interface RefreshLocks {
  readonly request: <T>(name: string, callback: () => Promise<T>) => Promise<T>;
}

export interface RefreshCoordinatorOptions<T> {
  readonly refresh: () => Promise<T>;
  /** `navigator.locks`; `undefined` where Web Locks are missing (old browsers, tests). */
  readonly locks: RefreshLocks | undefined;
}

export interface RefreshCoordinator<T> {
  readonly refresh: () => Promise<T>;
}

/**
 * Refresh-token rotation without races (F8):
 * - **single-flight**: concurrent callers in one tab share one request;
 * - **Web Lock**: tabs take turns, so a second tab waits and then presents the cookie the
 *   first tab's refresh just set, instead of the same (already rotated) one.
 * The API's 20 s grace window covers what is left: browsers without Web Locks, and a response
 * lost on the network.
 */
export function createRefreshCoordinator<T>(
  options: RefreshCoordinatorOptions<T>,
): RefreshCoordinator<T> {
  let inFlight: Promise<T> | undefined;
  const run = (): Promise<T> =>
    options.locks === undefined
      ? options.refresh()
      : options.locks.request(REFRESH_LOCK_NAME, options.refresh);
  return {
    refresh: () => {
      inFlight ??= run().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
  };
}

/** The browser's Web Locks, typed for the coordinator; `undefined` outside the browser. */
export function browserLocks(): RefreshLocks | undefined {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) {
    return undefined;
  }
  const { locks } = navigator;
  return { request: (name, callback) => locks.request(name, callback) };
}
