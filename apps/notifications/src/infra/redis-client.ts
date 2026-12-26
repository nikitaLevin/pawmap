import { Redis } from 'ioredis';

/** Injection token for the worker's ioredis client (sent-markers; BullMQ has its own). */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export interface RedisLogger {
  warn(context: object): void;
}

/**
 * Creates the client without connecting (mirrors the API's `infra/redis/redis-client.ts`).
 * Without an `error` listener ioredis reports every failed reconnect as an unhandled error.
 */
export function createRedisClient(url: string, logger: RedisLogger): Redis {
  const client = new Redis(url, { lazyConnect: true, connectionName: 'pawmap-notifications' });
  client.on('error', (error: Error) => {
    logger.warn({ msg: 'Redis connection error', reason: error.message });
  });
  return client;
}

/** Connects a client from {@link createRedisClient}; boot fails fast if Redis is unreachable. */
export async function connectRedisClient(client: Redis): Promise<Redis> {
  try {
    await client.connect();
    return client;
  } catch (error: unknown) {
    // Stop the reconnect loop, or it would keep the failed process alive.
    client.disconnect();
    throw error;
  }
}

/** QUITs a healthy connection; drops a broken one, where QUIT would wait for a reconnect. */
export async function closeRedisClient(client: Redis): Promise<void> {
  if (client.status === 'ready') {
    await client.quit();
    return;
  }
  client.disconnect();
}
