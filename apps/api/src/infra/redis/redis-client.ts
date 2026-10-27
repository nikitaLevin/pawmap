import { Redis } from 'ioredis';

/** Injection token for the shared ioredis client. */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export interface RedisLogger {
  warn(message: string): void;
}

/**
 * Creates the shared client without connecting. Without an `error` listener ioredis reports
 * every failed reconnect as an unhandled error event; this routes them to the logger instead.
 */
export function createRedisClient(url: string, logger: RedisLogger): Redis {
  const client = new Redis(url, { lazyConnect: true, connectionName: 'pawmap-api' });
  client.on('error', (error: Error) => {
    logger.warn(`Redis connection error: ${error.message}`);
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
