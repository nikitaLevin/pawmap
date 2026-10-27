import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const CONTAINER_TIMEOUT_MS = 180_000;
const TEST_TIMEOUT_MS = 60_000;

// Integration tests: the real AppModule against PostGIS and Redis in Testcontainers (PLAN §10).
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.int-spec.ts'],
    globalSetup: ['test/setup/containers.global-setup.ts'],
    hookTimeout: CONTAINER_TIMEOUT_MS,
    testTimeout: TEST_TIMEOUT_MS,
  },
});
