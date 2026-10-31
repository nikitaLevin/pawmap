import { type ThrottlerStorage } from '@nestjs/throttler';
import { type Redis } from 'ioredis';

/** Not exported from the package index. */
type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

const KEY_PREFIX = 'throttle';
const MS_PER_S = 1000;

/**
 * One atomic round trip per request: a fixed-window counter (`hits`) plus a block marker
 * (`block`) that outlives the window once the limit is exceeded. Both keys always carry a TTL.
 * Returns { hits, windowMsLeft, blocked (0/1), blockMsLeft }.
 */
const INCREMENT_SCRIPT = `
local blockMs = redis.call('PTTL', KEYS[2])
if blockMs > 0 then
  local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
  return { hits, math.max(redis.call('PTTL', KEYS[1]), 0), 1, blockMs }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local windowMs = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return { hits, windowMs, 1, tonumber(ARGV[3]) }
end
return { hits, windowMs, 0, 0 }
`;

function toSeconds(ms: number): number {
  return Math.ceil(ms / MS_PER_S);
}

/**
 * `@nestjs/throttler` storage on the shared Redis, so limits hold across API machines and
 * restarts. Written here because the community Redis storage does not support Nest 12 yet.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: Redis) {}

  async increment(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `${KEY_PREFIX}:${throttlerName}:${key}`;
    const reply = (await this.redis.eval(
      INCREMENT_SCRIPT,
      2,
      `${base}:hits`,
      `${base}:block`,
      ttlMs,
      limit,
      blockDurationMs,
    )) as [number, number, number, number];
    const [totalHits, windowMs, blocked, blockMs] = reply;
    return {
      totalHits,
      timeToExpire: toSeconds(windowMs),
      isBlocked: blocked === 1,
      timeToBlockExpire: toSeconds(blockMs),
    };
  }
}
