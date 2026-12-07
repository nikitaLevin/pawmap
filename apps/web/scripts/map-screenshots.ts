/**
 * Screenshots of the map preview for `docs/screenshots/` (step 6a): desktop and Pixel 7, light
 * and dark, plus Pixel 7 light with a dog card open.
 *
 *   pnpm --filter @pawmap/web screenshots:map            # production, credentials from .env.screenshots
 *   SCREENSHOT_BASE_URL=http://localhost:3000 …          # another deployment
 *
 * `.env.screenshots` (gitignored) holds SCREENSHOT_EMAIL and SCREENSHOT_PASSWORD of an account
 * that already exists; the script never registers one and never prints the values.
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { type Browser, chromium, devices, type Page } from '@playwright/test';

const DEFAULT_BASE_URL = 'https://pawmap-web.fly.dev';
const OUT_DIR =
  process.env.SCREENSHOT_OUT_DIR ?? resolve(import.meta.dirname, '../../../docs/screenshots');
const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
/** Time for the last tiles to paint after the network goes quiet. */
const SETTLE_MS = 2_500;
const MAP_TIMEOUT_MS = 60_000;
const SHEET_DOG = 'Maple, Golden Retriever';

interface Credentials {
  readonly email: string;
  readonly password: string;
}

interface Shot {
  readonly name: string;
  readonly device: 'desktop' | 'pixel7';
  readonly colorScheme: 'light' | 'dark';
  readonly openSheet: boolean;
}

const SHOTS: readonly Shot[] = [
  { name: 'map-desktop-light', device: 'desktop', colorScheme: 'light', openSheet: false },
  { name: 'map-desktop-dark', device: 'desktop', colorScheme: 'dark', openSheet: false },
  { name: 'map-pixel7-light', device: 'pixel7', colorScheme: 'light', openSheet: false },
  { name: 'map-pixel7-dark', device: 'pixel7', colorScheme: 'dark', openSheet: false },
  { name: 'map-pixel7-light-sheet', device: 'pixel7', colorScheme: 'light', openSheet: true },
];

function readCredentials(): Credentials {
  const email = process.env.SCREENSHOT_EMAIL;
  const password = process.env.SCREENSHOT_PASSWORD;
  if (email === undefined || email === '' || password === undefined || password === '') {
    throw new Error('Set SCREENSHOT_EMAIL and SCREENSHOT_PASSWORD (apps/web/.env.screenshots).');
  }
  return { email, password };
}

async function logIn(page: Page, baseUrl: string, { email, password }: Credentials): Promise<void> {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(`${baseUrl}/home`, { timeout: MAP_TIMEOUT_MS });
}

async function openDemoMap(page: Page, baseUrl: string): Promise<void> {
  await page.goto(`${baseUrl}/map?demo=munich`);
  await page.locator('.maplibregl-canvas').waitFor({ timeout: MAP_TIMEOUT_MS });
  await page.waitForLoadState('networkidle', { timeout: MAP_TIMEOUT_MS });
  await page.waitForTimeout(SETTLE_MS);
}

/** One context per shot: each logs in on its own, since contexts must not share a refresh token. */
async function takeShot(
  browser: Browser,
  shot: Shot,
  baseUrl: string,
  credentials: Credentials,
): Promise<void> {
  const device = shot.device === 'pixel7' ? devices['Pixel 7'] : { viewport: DESKTOP_VIEWPORT };
  const context = await browser.newContext({ ...device, colorScheme: shot.colorScheme });
  try {
    const page = await context.newPage();
    await logIn(page, baseUrl, credentials);
    await openDemoMap(page, baseUrl);
    if (shot.openSheet) {
      await page.getByRole('button', { name: SHEET_DOG }).click();
      await page.getByRole('dialog').waitFor();
      await page.waitForTimeout(SETTLE_MS);
    }
    await page.screenshot({ path: resolve(OUT_DIR, `${shot.name}.png`) });
    process.stdout.write(`saved ${shot.name}.png\n`);
  } finally {
    await context.close();
  }
}

async function main(): Promise<void> {
  const baseUrl = process.env.SCREENSHOT_BASE_URL ?? DEFAULT_BASE_URL;
  const credentials = readCredentials();
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const shot of SHOTS) {
      await takeShot(browser, shot, baseUrl, credentials);
    }
  } finally {
    await browser.close();
  }
}

await main();
