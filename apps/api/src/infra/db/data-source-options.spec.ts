import { describe, expect, it } from 'vitest';

import { buildDataSourceOptions, DATABASE_CONNECT_TIMEOUT_MS } from './data-source-options.js';
import { MIGRATIONS } from './migrations/index.js';
import { SnakeNamingStrategy } from './snake-naming-strategy.js';

const DATABASE_URL = 'postgres://pawmap:pawmap@localhost:5432/pawmap';

describe('buildDataSourceOptions', () => {
  it('connects to DATABASE_URL with snake_case names and the registered migrations', () => {
    const options = buildDataSourceOptions({ DATABASE_URL });

    expect(options).toMatchObject({ type: 'postgres', url: DATABASE_URL, migrations: MIGRATIONS });
    expect(options.namingStrategy).toBeInstanceOf(SnakeNamingStrategy);
  });

  it('never synchronizes the schema', () => {
    expect(buildDataSourceOptions({ DATABASE_URL }).synchronize).toBe(false);
  });

  it('leaves extensions to the migrations instead of installing them on connect', () => {
    expect(buildDataSourceOptions({ DATABASE_URL })).toMatchObject({ installExtensions: false });
  });

  it('bounds connection attempts, so an unreachable database cannot exhaust the pool', () => {
    expect(buildDataSourceOptions({ DATABASE_URL })).toMatchObject({
      connectTimeoutMS: DATABASE_CONNECT_TIMEOUT_MS,
    });
    expect(DATABASE_CONNECT_TIMEOUT_MS).toBeGreaterThan(0);
  });
});
