/**
 * Loads `.env` (git-ignored, copied from `.env.example`) into `process.env` for local runs.
 * Variables already set in the environment win. A missing file is fine: production sets
 * everything through `fly secrets`.
 */
export function loadEnvFile(path = '.env'): void {
  try {
    process.loadEnvFile(path);
  } catch (error: unknown) {
    if (isMissingFile(error)) {
      return;
    }
    throw error;
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
