import { describe, expect, it, vi } from 'vitest';

import {
  createRefreshCoordinator,
  REFRESH_LOCK_NAME,
  type RefreshLocks,
} from './refresh-coordinator';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A LockManager stand-in that runs callbacks one at a time, like the browser's. */
function fakeLocks(): RefreshLocks & { readonly names: string[] } {
  const names: string[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  return {
    names,
    request: <T>(name: string, callback: () => Promise<T>) => {
      names.push(name);
      const run = tail.then(callback);
      tail = run.catch(() => undefined);
      return run;
    },
  };
}

describe('createRefreshCoordinator', () => {
  it('shares one in-flight refresh between concurrent callers in a tab (single-flight)', async () => {
    const pending = deferred<string>();
    const refresh = vi.fn(() => pending.promise);
    const coordinator = createRefreshCoordinator({ refresh, locks: undefined });

    const first = coordinator.refresh();
    const second = coordinator.refresh();
    pending.resolve('session');

    await expect(Promise.all([first, second])).resolves.toEqual(['session', 'session']);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('starts a new refresh once the previous one settled', async () => {
    const refresh = vi.fn(() => Promise.resolve('session'));
    const coordinator = createRefreshCoordinator({ refresh, locks: undefined });

    await coordinator.refresh();
    await coordinator.refresh();

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('runs the refresh under the cross-tab Web Lock (F8)', async () => {
    const locks = fakeLocks();
    const coordinator = createRefreshCoordinator({
      refresh: () => Promise.resolve('session'),
      locks,
    });

    await coordinator.refresh();

    expect(locks.names).toEqual([REFRESH_LOCK_NAME]);
  });

  it('lets a second tab refresh only after the first tab’s refresh finished', async () => {
    const locks = fakeLocks();
    const order: string[] = [];
    const firstDone = deferred<string>();
    const tabA = createRefreshCoordinator({
      refresh: async () => {
        order.push('A start');
        const session = await firstDone.promise;
        order.push('A end');
        return session;
      },
      locks,
    });
    const tabB = createRefreshCoordinator({
      refresh: () => {
        order.push('B start');
        return Promise.resolve('session B');
      },
      locks,
    });

    const a = tabA.refresh();
    const b = tabB.refresh();
    await Promise.resolve();
    firstDone.resolve('session A');

    await expect(Promise.all([a, b])).resolves.toEqual(['session A', 'session B']);
    expect(order).toEqual(['A start', 'A end', 'B start']);
  });

  it('passes a failure to every waiting caller and allows a retry afterwards', async () => {
    const refresh = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('session');
    const coordinator = createRefreshCoordinator({ refresh, locks: undefined });

    const results = await Promise.allSettled([coordinator.refresh(), coordinator.refresh()]);
    const retried = await coordinator.refresh();

    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(retried).toBe('session');
  });
});
