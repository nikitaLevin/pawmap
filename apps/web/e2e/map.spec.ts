import { type Page } from '@playwright/test';

import {
  expect,
  newOwner,
  recordConsoleErrors,
  recordCspViolations,
  registerThroughForm,
  test,
} from './fixtures';
import { MAP_TILE_ORIGIN } from '../src/config/map';
import { LAST_POSITION_KEY } from '../src/features/map/last-position';
import { LOCATE_GIVE_UP_MS } from '../src/features/map/use-map-center';

const DEMO_WALKER_COUNT = 10;
const MAP_LOAD_TIMEOUT_MS = 30_000;

/** A style with no sources: MapLibre loads completely without any tile, glyph or sprite. */
const OFFLINE_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8e2dc' } }],
};

/**
 * Keeps CI independent of OpenFreeMap: no request leaves for the tile origin. The style gets
 * the offline stand-in, anything else is refused. Routed on the context, so requests the app's
 * service worker makes (it handles cross-origin fetches as network-only) are caught as well.
 * Returns the URLs that were intercepted.
 */
async function blockTiles(page: Page): Promise<string[]> {
  const intercepted: string[] = [];
  await page.context().route(`${MAP_TILE_ORIGIN}/**`, (route) => {
    intercepted.push(route.request().url());
    return route.request().url().includes('/styles/')
      ? route.fulfill({ json: OFFLINE_STYLE, headers: { 'Access-Control-Allow-Origin': '*' } })
      : route.abort();
  });
  return intercepted;
}

function walkerMarkers(page: Page) {
  return page.getByRole('button', { name: /^[A-Z][a-z]+, / });
}

interface ControlledGeolocation {
  /** Answers every pending `getCurrentPosition` call with this fix. */
  readonly deliver: (latitude: number, longitude: number) => Promise<void>;
}

/**
 * Replaces `navigator.geolocation` with one that answers only when the test says so, so the
 * order of events is fixed: never answering is an ignored permission prompt, and a fix sent
 * after the map has loaded proves the camera moves to it (rather than opening there).
 */
async function stubControlledGeolocation(page: Page): Promise<ControlledGeolocation> {
  await page.addInitScript(() => {
    type Success = (position: { coords: { latitude: number; longitude: number } }) => void;
    const pending: Success[] = [];
    Object.defineProperty(window, '__deliverFix', {
      value: (latitude: number, longitude: number) => {
        for (const success of pending.splice(0)) {
          success({ coords: { latitude, longitude } });
        }
      },
    });
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: (success: Success) => {
          pending.push(success);
        },
        watchPosition: () => 0,
        clearWatch: () => undefined,
      },
      configurable: true,
    });
  });
  return {
    deliver: (latitude, longitude) =>
      page.evaluate(
        ([lat, lng]) => {
          (window as unknown as { __deliverFix: (a: number, b: number) => void }).__deliverFix(
            lat,
            lng,
          );
        },
        [latitude, longitude] as const,
      ),
  };
}

async function openDemoMap(page: Page): Promise<void> {
  await registerThroughForm(page, newOwner());
  await page.goto('/map?demo=munich');
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: MAP_LOAD_TIMEOUT_MS });
}

test.describe('map preview, tiles blocked', () => {
  let intercepted: string[] = [];

  test.beforeEach(async ({ page }) => {
    intercepted = await blockTiles(page);
  });

  test('demo mode shows the owner, every demo walker and the demo label', async ({ page }) => {
    await openDemoMap(page);

    // The stand-in style really replaced the network, so this run did not depend on it.
    expect(intercepted.some((url) => url.includes('/styles/'))).toBe(true);
    expect(intercepted.filter((url) => !url.includes('/styles/'))).toEqual([]);
    await expect(page.getByRole('img', { name: 'You' })).toBeVisible();
    await expect(walkerMarkers(page)).toHaveCount(DEMO_WALKER_COUNT);
    await expect(page.getByText('Preview · demo data')).toBeVisible();
  });

  test('the map fills the screen above the bottom navigation', async ({ page }) => {
    await openDemoMap(page);
    const nav = page.getByRole('navigation', { name: 'Main' });

    await expect(nav).toBeVisible();
    const viewport = page.viewportSize();
    const canvas = await page.locator('.maplibregl-canvas').boundingBox();
    const navBox = await nav.boundingBox();
    expect(viewport).not.toBeNull();
    expect(canvas).not.toBeNull();
    expect(navBox).not.toBeNull();
    if (viewport === null || canvas === null || navBox === null) {
      return;
    }
    // Within a few pixels: the map ends where the nav starts, and the nav is at the bottom.
    expect(Math.abs(canvas.y + canvas.height - navBox.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(navBox.y + navBox.height - viewport.height)).toBeLessThanOrEqual(2);
    expect(canvas.height).toBeGreaterThan(viewport.height / 2);
  });

  test('a marker opens the dog card with "Say hi" disabled', async ({ page }) => {
    await openDemoMap(page);

    await page.getByRole('button', { name: 'Biscuit, Beagle' }).click();

    const sheet = page.getByRole('dialog', { name: 'Biscuit' });
    await expect(sheet).toContainText('Walking for 12 min');
    await expect(sheet.getByRole('button', { name: 'Say hi' })).toBeDisabled();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
  });

  test('the page runs without console errors or CSP violations', async ({ page }) => {
    const violations = await recordCspViolations(page);
    const consoleErrors = recordConsoleErrors(page);

    await openDemoMap(page);
    await page.getByRole('button', { name: 'Luna, Border Collie' }).click();
    await expect(page.getByRole('dialog', { name: 'Luna' })).toBeVisible();

    expect(await violations()).toEqual([]);
    expect(consoleErrors()).toEqual([]);
  });

  test.describe('without demo mode', () => {
    test('falls back to Munich and explains why when location is denied', async ({ page }) => {
      await registerThroughForm(page, newOwner());

      await page.goto('/map');

      await expect(page.getByRole('status')).toContainText('so the map shows Munich');
      await expect(page.getByRole('img', { name: 'You' })).toHaveCount(0);
      await expect(walkerMarkers(page)).toHaveCount(DEMO_WALKER_COUNT);
    });

    test('shows the map while locating and offers Munich only after a while', async ({ page }) => {
      await registerThroughForm(page, newOwner());
      await stubControlledGeolocation(page);
      await page.clock.install();
      const fallback = page.getByRole('button', { name: 'Show Munich instead' });

      await page.goto('/map');

      await expect(page.locator('.maplibregl-canvas')).toBeVisible({
        timeout: MAP_LOAD_TIMEOUT_MS,
      });
      await expect(page.getByRole('status')).toHaveText('Finding your location…');
      await expect(fallback).toHaveCount(0);
      await page.clock.fastForward(LOCATE_GIVE_UP_MS);
      await fallback.click();
      await expect(page.getByRole('status')).toContainText('the map shows Munich');
      await expect(fallback).toHaveCount(0);
    });

    test('moves the loaded map to a fix that arrives later, and keeps only a rounded position', async ({
      page,
    }) => {
      await registerThroughForm(page, newOwner());
      const geolocation = await stubControlledGeolocation(page);
      await page.goto('/map');
      // Opened on Munich; Berlin is far outside this view until the camera moves.
      await expect(page.locator('.maplibregl-canvas')).toBeVisible({
        timeout: MAP_LOAD_TIMEOUT_MS,
      });
      await expect(walkerMarkers(page)).toHaveCount(DEMO_WALKER_COUNT);

      await geolocation.deliver(52.516_3, 13.377_7);

      await expect(page.getByRole('img', { name: 'You' })).toBeInViewport();
      await expect(page.getByText('Finding your location…')).toHaveCount(0);
      const saved = await page.evaluate((key) => localStorage.getItem(key), LAST_POSITION_KEY);
      expect(JSON.parse(saved ?? 'null')).toEqual({ latitude: 52.52, longitude: 13.38 });
    });
  });
});

// With real OpenFreeMap tiles: run locally / by hand, never in CI (no third-party network there).
test.describe('map preview, real tiles', () => {
  test.skip(process.env.CI !== undefined, 'needs the OpenFreeMap network; run locally');

  test('loads style, tiles and worker within the CSP and credits the map data', async ({
    page,
  }) => {
    const violations = await recordCspViolations(page);
    const consoleErrors = recordConsoleErrors(page);
    const firstTile = page.waitForResponse(
      (response) => response.url().startsWith(MAP_TILE_ORIGIN) && response.url().endsWith('.pbf'),
      { timeout: MAP_LOAD_TIMEOUT_MS },
    );

    await openDemoMap(page);

    expect((await firstTile).ok()).toBe(true);
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText('OpenStreetMap');
    expect(await violations()).toEqual([]);
    expect(consoleErrors()).toEqual([]);
  });
});
