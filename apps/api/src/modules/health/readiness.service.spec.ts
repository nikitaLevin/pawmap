import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ServiceUnavailableError } from '../../common/errors/domain-error.js';
import {
  type DependencyProbe,
  READINESS_TIMEOUT_MS,
  ReadinessService,
} from './readiness.service.js';

function probe(name: string, ping: () => Promise<void>): DependencyProbe {
  return { name, ping };
}

const up = (): Promise<void> => Promise.resolve();
const down = (): Promise<void> => Promise.reject(new Error('ECONNREFUSED'));
const hanging = (): Promise<void> => new Promise(() => undefined);

describe('ReadinessService', () => {
  it('resolves when every dependency answers', async () => {
    const service = new ReadinessService([probe('postgres', up), probe('redis', up)]);

    await expect(service.assertReady()).resolves.toBeUndefined();
  });

  it('throws ServiceUnavailableError when a dependency fails', async () => {
    const service = new ReadinessService([probe('postgres', up), probe('redis', down)]);

    await expect(service.assertReady()).rejects.toThrow(ServiceUnavailableError);
  });

  it('reports which dependencies are down', async () => {
    const service = new ReadinessService([probe('postgres', down), probe('redis', down)]);

    const report = await service.check();

    expect(report).toEqual({ ready: false, down: ['postgres', 'redis'] });
  });

  it('checks dependencies in parallel', async () => {
    const calls: string[] = [];
    const tracked = (name: string): DependencyProbe =>
      probe(name, () => {
        calls.push(name);
        return new Promise((resolve) => setTimeout(resolve, 0));
      });
    const service = new ReadinessService([tracked('postgres'), tracked('redis')]);

    const pending = service.check();

    expect(calls).toEqual(['postgres', 'redis']);
    await pending;
  });

  describe('with a dependency that never answers', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('treats it as down after the readiness timeout', async () => {
      const service = new ReadinessService([probe('postgres', up), probe('redis', hanging)]);

      const pending = service.check();
      await vi.advanceTimersByTimeAsync(READINESS_TIMEOUT_MS);

      await expect(pending).resolves.toEqual({ ready: false, down: ['redis'] });
    });
  });
});
