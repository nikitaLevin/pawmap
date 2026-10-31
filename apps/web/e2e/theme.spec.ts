import { type Page } from '@playwright/test';

import { expect, test } from './fixtures';

/** `--background` of the two themes in `src/app/globals.css` (`:root` and `.dark`). */
const LIGHT_BACKGROUND = 'rgb(250, 247, 244)';
const DARK_BACKGROUND = 'rgb(23, 18, 16)';

function bodyBackground(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

/** Records Content-Security-Policy violations from the first script on, in every document. */
async function recordCspViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __cspViolations: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} ${event.blockedURI} at ${event.sourceFile}`);
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations);
}

test.describe('on a device in dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('the first paint is dark, before React hydrates', async ({ page }) => {
    // Without the JS bundles only the HTML, the CSS and inline scripts run: the dark class can
    // come only from next-themes' pre-paint script, so a blocked or late script would show here.
    await page.route('**/_next/static/**/*.js', (route) => route.abort());

    await page.goto('/');

    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    expect(await bodyBackground(page)).toBe(DARK_BACKGROUND);
  });

  test('pages and forms run without CSP violations', async ({ page }) => {
    const violations = await recordCspViolations(page);

    await page.goto('/login');
    // Validation runs the shared zod schemas in the browser.
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();

    expect(await violations()).toEqual([]);
  });

  test('the theme follows a live change of the system setting', async ({ page }) => {
    await page.goto('/');
    expect(await bodyBackground(page)).toBe(DARK_BACKGROUND);

    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
    expect(await bodyBackground(page)).toBe(LIGHT_BACKGROUND);

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    expect(await bodyBackground(page)).toBe(DARK_BACKGROUND);
  });
});

test.describe('on a device in light mode', () => {
  test.use({ colorScheme: 'light' });

  test('the first paint is light', async ({ page }) => {
    await page.route('**/_next/static/**/*.js', (route) => route.abort());

    await page.goto('/');

    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
    expect(await bodyBackground(page)).toBe(LIGHT_BACKGROUND);
  });
});
