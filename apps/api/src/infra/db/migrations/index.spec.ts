import { readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { MIGRATIONS } from './index.js';

const MIGRATION_FILE = /^(\d{13})-([a-z0-9]+(?:-[a-z0-9]+)*)\.ts$/;

function migrationFiles(): string[] {
  const dir = dirname(fileURLToPath(import.meta.url));
  return readdirSync(dir)
    .filter((file) => !file.startsWith('index.'))
    .sort();
}

describe('MIGRATIONS', () => {
  it('registers every migration file in the directory, in timestamp order', () => {
    const fromFiles = migrationFiles().map((file) => {
      const [, timestamp = '', name = ''] = MIGRATION_FILE.exec(file) ?? [];
      const className = name.replace(/(?:^|-)([a-z0-9])/g, (_, c: string) => c.toUpperCase());
      return `${className}${timestamp}`;
    });

    expect(MIGRATIONS.map((migration) => migration.name)).toEqual(fromFiles);
  });

  it('names migration files <13-digit timestamp>-<kebab-case-name>.ts', () => {
    for (const file of migrationFiles()) {
      expect(file).toMatch(MIGRATION_FILE);
    }
  });
});
