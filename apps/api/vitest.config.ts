import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // SWC emits the decorator metadata Nest DI relies on (guarded by src/decorator-metadata.spec.ts).
  plugins: [swc.vite({ module: { type: 'es6' } })],
  // graphql 16 has no `exports` map: Node (and so production, Nest and Apollo) loads its CommonJS
  // build, while Vite would pick `index.mjs` for our sources through the `module` field. Two
  // copies make graphql refuse types "from another module or realm", so tests load Node's.
  resolve: { alias: [{ find: /^graphql$/, replacement: 'graphql/index.js' }] },
  test: {
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Entry points and generated migrations; all are exercised by the integration tests
      // (migrations.int-spec runs every migration up and down) and the CI migrations job.
      exclude: [
        'src/**/*.spec.ts',
        'src/main.ts',
        'src/infra/db/data-source.ts',
        'src/infra/db/migrations/[0-9]*.ts',
      ],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
