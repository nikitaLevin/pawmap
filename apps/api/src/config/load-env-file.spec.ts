import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadEnvFile } from './load-env-file.js';

const KEY = 'PAWMAP_LOAD_ENV_FILE_TEST';

describe('loadEnvFile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pawmap-env-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- test cleanup of a process-wide variable
    delete process.env[KEY];
  });

  it('loads variables from the file into process.env', () => {
    const path = join(dir, '.env');
    writeFileSync(path, `${KEY}=from-file\n`);

    loadEnvFile(path);

    expect(process.env[KEY]).toBe('from-file');
  });

  it('keeps a variable that is already set in the environment', () => {
    const path = join(dir, '.env');
    writeFileSync(path, `${KEY}=from-file\n`);
    process.env[KEY] = 'from-shell';

    loadEnvFile(path);

    expect(process.env[KEY]).toBe('from-shell');
  });

  it('does nothing when the file does not exist, as in production', () => {
    expect(() => {
      loadEnvFile(join(dir, 'missing.env'));
    }).not.toThrow();
  });

  it('rethrows errors other than a missing file', () => {
    expect(() => {
      loadEnvFile(dir);
    }).toThrow();
  });
});
