import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildDataSourceOptions } from '../../../src/infra/db/data-source-options.js';
import { MIGRATIONS } from '../../../src/infra/db/migrations/index.js';
import { createTestDatabase, type TestDatabase } from '../../support/test-database.js';

async function installedExtensions(dataSource: DataSource): Promise<string[]> {
  const rows: { extname: string }[] = await dataSource.query(
    "SELECT extname FROM pg_extension WHERE extname IN ('postgis', 'citext') ORDER BY extname",
  );
  return rows.map((row) => row.extname);
}

async function appliedMigrations(dataSource: DataSource): Promise<number> {
  const rows: { count: string }[] = await dataSource.query('SELECT count(*) FROM migrations');
  return Number(rows[0]?.count);
}

describe('migrations (PostGIS)', () => {
  let database: TestDatabase;
  let dataSource: DataSource;

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    dataSource = await new DataSource(
      buildDataSourceOptions({ DATABASE_URL: database.url }),
    ).initialize();
  });

  afterAll(async () => {
    await dataSource.destroy();
    await database.drop();
  });

  it('starts from a database without the extensions', async () => {
    expect(await installedExtensions(dataSource)).toEqual([]);
  });

  it('applies every migration to an empty database and installs postgis and citext', async () => {
    const applied = await dataSource.runMigrations();

    expect(applied).toHaveLength(MIGRATIONS.length);
    expect(await installedExtensions(dataSource)).toEqual(['citext', 'postgis']);
  });

  it('has no entity changes without a migration (drift check)', async () => {
    const pending = await dataSource.driver.createSchemaBuilder().log();

    expect(pending.upQueries.map((query) => query.query)).toEqual([]);
  });

  it('reverts every migration back to an empty schema', async () => {
    for (const _migration of MIGRATIONS) {
      await dataSource.undoLastMigration();
    }

    expect(await appliedMigrations(dataSource)).toBe(0);
    expect(await installedExtensions(dataSource)).toEqual([]);
  });

  it('can be applied again after a full revert', async () => {
    await dataSource.runMigrations();

    expect(await appliedMigrations(dataSource)).toBe(MIGRATIONS.length);
  });
});
