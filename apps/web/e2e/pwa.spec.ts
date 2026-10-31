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
  // switched off, but only once the worker is `activated`: Serwist turns preload on in its
  // `activate` handler, and `ready` can resolve before that handler has run.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const worker = registration.active;
    if (worker !== null && worker.state !== 'activated') {
      await new Promise<void>((resolve) => {
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') {
            resolve();
          }
        });
      });
    }
    await registration.navigationPreload.disable();
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  await context.route('**/login?from=offline-test', (route) => route.abort('internetdisconnected'));

  await page.goto('/login?from=offline-test');

  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
});
