// Same images as docker/compose.yml and production (PLAN §8).
export const POSTGRES_IMAGE = 'postgis/postgis:17-3.5';
/** postgis/postgis publishes amd64 only; Docker Desktop emulates it on Apple silicon. */
export const POSTGRES_PLATFORM = 'linux/amd64';
export const REDIS_IMAGE = 'redis:7-alpine';
