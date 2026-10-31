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

export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    await provide({ ...extraHTTPHeaders, 'Fly-Client-IP': uniqueClientIp() });
  },
});

export { expect };
