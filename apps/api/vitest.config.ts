import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // SWC emits the decorator metadata Nest DI relies on (guarded by src/decorator-metadata.spec.ts).
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Entry points; both are exercised by the integration tests and the CI migrations job.
      exclude: ['src/**/*.spec.ts', 'src/main.ts', 'src/infra/db/data-source.ts'],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
