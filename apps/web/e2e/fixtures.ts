import { randomBytes, randomUUID } from 'node:crypto';

import { expect, type Page, test as base } from '@playwright/test';

/** Six random 16-bit groups after the documentation prefix `2001:db8::/32`. */
const IP_RANDOM_BYTES = 12;

/**
 * A fresh public address per test, sent as `Fly-Client-IP` like Fly's edge would. The web proxy
 * forwards it and the API keys its per-IP limits on it (F5), so tests do not share the
 * registration limit (5 per hour per address).
 */
function uniqueClientIp(): string {
  const groups = randomBytes(IP_RANDOM_BYTES).toString('hex').match(/.{4}/g) ?? [];
  return `2001:db8:${groups.join(':')}`;
}

export interface Owner {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

export function newOwner(): Owner {
  const id = randomUUID().slice(0, 8);
  return {
    name: `Alex ${id}`,
    email: `owner-${id}@example.com`,
    password: 'correct horse battery',
  };
}

/** Registers through the form and waits for the signed-in home. */
export async function registerThroughForm(page: Page, owner: Owner): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Your name').fill(owner.name);
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL('/home');
  await expect(page.getByRole('heading', { level: 1, name: `Hi, ${owner.name}` })).toBeVisible();
}

/** Records Content-Security-Policy violations from the first script on, in every document. */
export async function recordCspViolations(page: Page): Promise<() => Promise<string[]>> {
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

/** Collects `console.error` messages and uncaught page errors. */
export function recordConsoleErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return () => [...errors];
}

/** The app's own API calls, the only requests whose client address the API looks at. */
function isOwnApiCall(url: URL, appOrigin: string): boolean {
  return (
    url.origin === appOrigin && (url.pathname.startsWith('/api/') || url.pathname === '/graphql')
  );
}

export const test = base.extend({
  // Only on the app's API calls, not as `extraHTTPHeaders`: a custom header on a cross-origin
  // request (map tiles) forces a CORS preflight that a browser never sends in real use.
  context: async ({ context, baseURL }, provide) => {
    const appOrigin = new URL(baseURL ?? 'http://localhost:3000').origin;
    const clientIp = uniqueClientIp();
    await context.route(
      (url) => isOwnApiCall(url, appOrigin),
      (route) =>
        route.continue({ headers: { ...route.request().headers(), 'fly-client-ip': clientIp } }),
    );
    await provide(context);
  },
});

export { expect };
