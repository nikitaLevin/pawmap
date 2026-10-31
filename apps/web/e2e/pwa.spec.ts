import { expect, test } from './fixtures';

test('the app is installable: manifest linked and service worker active', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(new URL(scope).pathname).toBe('/');
});

test('a page that cannot load offline shows the offline page', async ({ context, page }) => {
  await page.goto('/');
  // Playwright's offline mode does not reach service-worker navigations, but its routes do
  // see the worker's own fetches. Navigation preload would fetch around the worker, so it is
  // switched off for this registration, and the page is reloaded to be controlled by it.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.navigationPreload.disable();
  });
  await page.reload();
  await context.route('**/login?from=offline-test', (route) => route.abort('internetdisconnected'));

  await page.goto('/login?from=offline-test');

  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
});
