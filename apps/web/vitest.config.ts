import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: ['./vitest.setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Framework glue that only runs in a browser or at build time; covered by E2E (PLAN §10.1).
      exclude: [
        'src/**/*.spec.{ts,tsx}',
        'src/app/layout.tsx',
        'src/app/sw.ts',
        'src/app/icon.tsx',
        'src/app/apple-icon.tsx',
        'src/app/serwist/**',
        // MapLibre needs WebGL; specs mock it, `e2e/map.spec.ts` drives the real one.
        'src/features/map/walk-map.tsx',
      ],
      thresholds: { lines: 70, branches: 70 },
    },
  },
});
