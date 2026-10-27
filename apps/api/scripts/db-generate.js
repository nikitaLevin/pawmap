// Generates a TypeORM migration from entity changes against a migrated database.
// Usage: pnpm --filter api db:generate -- <kebab-case-name>   (e.g. add-users)
// Then register the new class in src/infra/db/migrations/index.ts and review the SQL by hand.
import { spawnSync } from 'node:child_process';

const MIGRATIONS_DIR = 'src/infra/db/migrations';
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const name = process.argv.slice(2).find((arg) => arg !== '--');
if (name === undefined || !NAME_PATTERN.test(name)) {
  process.stderr.write('Usage: pnpm --filter api db:generate -- <kebab-case-name>\n');
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run('typeorm', [
  'migration:generate',
  '--pretty',
  '-d',
  'dist/infra/db/data-source.js',
  `${MIGRATIONS_DIR}/${name}`,
]);
// TypeORM writes double quotes and value imports; bring the file in line with the codebase.
run('eslint', ['--fix', MIGRATIONS_DIR]);
run('prettier', ['--write', MIGRATIONS_DIR]);
