import { defineConfig, devices } from '@playwright/test';

const isCi = process.env.CI !== undefined;

/**
 * E2E against a running stack: `docker compose -f docker/compose.yml --profile full up` serves
 * the production builds of web, api and worker on localhost (PLAN §10.2). `E2E_BASE_URL`
 * points elsewhere, e.g. `pnpm dev`.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'mobile-chrome', use: devices['Pixel 7'] },
  ],
});
