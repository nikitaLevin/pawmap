import { type Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { closeRedisClient, connectRedisClient, createRedisClient } from './redis-client.js';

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

    expect(warn).toHaveBeenCalledWith({
      msg: 'Redis connection error',
      reason: 'connect ECONNREFUSED 127.0.0.1:6379',
    });
  });

  it('identifies the connection to Redis as the worker', () => {
    client = createRedisClient('redis://localhost:6379', { warn: vi.fn() });

    expect(client.options.connectionName).toBe('pawmap-notifications');
  });
});

describe('connectRedisClient', () => {
  it('stops reconnecting when the first connect fails, so a failed boot exits', async () => {
    const disconnect = vi.fn();
    const client = {
      connect: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      disconnect,
    } as unknown as Redis;

    await expect(connectRedisClient(client)).rejects.toThrow('ECONNREFUSED');
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('returns the connected client', async () => {
    const client = { connect: vi.fn().mockResolvedValue(undefined) } as unknown as Redis;

    await expect(connectRedisClient(client)).resolves.toBe(client);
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
