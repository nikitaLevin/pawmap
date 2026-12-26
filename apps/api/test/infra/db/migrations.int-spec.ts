import { randomUUID } from 'node:crypto';

import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildDataSourceOptions } from '../../../src/infra/db/data-source-options.js';
import { MIGRATIONS } from '../../../src/infra/db/migrations/index.js';
import { started } from '../../support/started.js';
import { createTestDatabase, type TestDatabase } from '../../support/test-database.js';

async function installedExtensions(dataSource: DataSource): Promise<string[]> {
  const rows: { extname: string }[] = await dataSource.query(
    "SELECT extname FROM pg_extension WHERE extname IN ('postgis', 'citext') ORDER BY extname",
  );
  return rows.map((row) => row.extname);
}

/** Tables the app owns: everything in `public` except TypeORM's and PostGIS's bookkeeping. */
async function appTables(dataSource: DataSource): Promise<string[]> {
  const rows: { table_name: string }[] = await dataSource.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       AND table_name NOT IN ('migrations', 'spatial_ref_sys')
     ORDER BY table_name`,
  );
  return rows.map((row) => row.table_name);
}

async function insertUser(dataSource: DataSource, email: string): Promise<string> {
  const id = randomUUID();
  await dataSource.query(
    `INSERT INTO users (id, email, password_hash, display_name) VALUES ($1, $2, 'hash', 'Alex')`,
    [id, email],
  );
  return id;
}

async function appliedMigrations(dataSource: DataSource): Promise<number> {
  const rows: { count: string }[] = await dataSource.query('SELECT count(*) FROM migrations');
  return Number(rows[0]?.count);
}

describe('migrations (PostGIS)', () => {
  let database: TestDatabase | undefined;
  let dataSource: DataSource | undefined;

  const db = (): DataSource => started(dataSource, 'dataSource');

  beforeAll(async () => {
    database = await createTestDatabase(inject('postgresAdminUrl'));
    dataSource = await new DataSource(
      buildDataSourceOptions({ DATABASE_URL: database.url }),
    ).initialize();
  });

  // F3: clean up only what was created, so a failing beforeAll reports its own error
  // instead of a TypeError from destroying an undefined data source.
  afterAll(async () => {
    if (dataSource?.isInitialized === true) {
      await dataSource.destroy();
    }
    await database?.drop();
  });

  it('starts from a database without the extensions', async () => {
    expect(await installedExtensions(db())).toEqual([]);
  });

  it('applies every migration to an empty database and installs postgis and citext', async () => {
    const applied = await db().runMigrations();

    expect(applied).toHaveLength(MIGRATIONS.length);
    expect(await installedExtensions(db())).toEqual(['citext', 'postgis']);
  });

  it('has no entity changes without a migration (drift check)', async () => {
    const pending = await db().driver.createSchemaBuilder().log();

    expect(pending.upQueries.map((query) => query.query)).toEqual([]);
  });

  it('creates the users, refresh_tokens, dogs and email_tokens tables', async () => {
    expect(await appTables(db())).toEqual(['dogs', 'email_tokens', 'refresh_tokens', 'users']);
  });

  it('enforces unique emails case-insensitively (citext)', async () => {
    await insertUser(db(), 'Case@Example.com');

    await expect(insertUser(db(), 'case@example.com')).rejects.toThrow(/duplicate key/);
  });

  it('defaults new users to role user, unverified and not a demo account', async () => {
    const id = await insertUser(db(), 'defaults@example.com');

    const rows: unknown[] = await db().query(
      'SELECT role, email_verified_at, is_demo, interests FROM users WHERE id = $1',
      [id],
    );
    expect(rows).toEqual([
      { role: 'user', email_verified_at: null, is_demo: false, interests: [] },
    ]);
  });

  it('deletes a user’s refresh tokens together with the user', async () => {
    const userId = await insertUser(db(), 'cascade@example.com');
    await db().query(
      `INSERT INTO refresh_tokens (id, user_id, family_id, token_hash, expires_at)
       VALUES ($1, $2, $1, 'hash-1', now() + interval '1 day')`,
      [randomUUID(), userId],
    );

    await db().query('DELETE FROM users WHERE id = $1', [userId]);

    const rows: unknown[] = await db().query('SELECT id FROM refresh_tokens WHERE user_id = $1', [
      userId,
    ]);
    expect(rows).toEqual([]);
  });

  it('reverts every migration back to an empty schema', async () => {
    for (const _migration of MIGRATIONS) {
      await db().undoLastMigration();
    }

    expect(await appliedMigrations(db())).toBe(0);
    expect(await installedExtensions(db())).toEqual([]);
    expect(await appTables(db())).toEqual([]);
  });

  it('can be applied again after a full revert', async () => {
    await db().runMigrations();

    expect(await appliedMigrations(db())).toBe(MIGRATIONS.length);
  });
});
