import { type Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { closeRedisClient, createRedisClient } from './redis-client.js';

describe('createRedisClient', () => {
  let client: Redis | undefined;

  afterEach(() => {
    client?.disconnect();
    client = undefined;
  });

  it('does not connect until asked, so the module controls when boot fails', () => {
    client = createRedisClient('redis://localhost:6379', { warn: vi.fn() });

    expect(client.status).toBe('wait');
  });

  it('logs connection errors instead of crashing on an unhandled error event', () => {
    const warn = vi.fn();
    client = createRedisClient('redis://localhost:6379', { warn });

    client.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:6379'));

    expect(warn).toHaveBeenCalledWith(
      'Redis connection error: connect ECONNREFUSED 127.0.0.1:6379',
    );
  });

  it('identifies the connection to Redis as the API', () => {
    client = createRedisClient('redis://localhost:6379', { warn: vi.fn() });

    expect(client.options.connectionName).toBe('pawmap-api');
  });
});

describe('closeRedisClient', () => {
  it('sends QUIT on a ready connection so pending replies are delivered', async () => {
    const quit = vi.fn().mockResolvedValue('OK');
    const disconnect = vi.fn();

    await closeRedisClient({ status: 'ready', quit, disconnect } as unknown as Redis);

    expect(quit).toHaveBeenCalledOnce();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it('drops a connection that is not ready instead of waiting on QUIT', async () => {
    const quit = vi.fn();
    const disconnect = vi.fn();

    await closeRedisClient({ status: 'reconnecting', quit, disconnect } as unknown as Redis);

    expect(disconnect).toHaveBeenCalledOnce();
    expect(quit).not.toHaveBeenCalled();
  });
});
