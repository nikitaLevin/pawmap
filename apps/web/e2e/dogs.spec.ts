import { type Page } from '@playwright/test';

import {
  expect,
  newOwner,
  recordConsoleErrors,
  recordCspViolations,
  registerThroughForm,
  test,
} from './fixtures';

function dogsSection(page: Page) {
  return page.getByRole('region', { name: 'Your dogs' });
}

async function openProfile(page: Page): Promise<void> {
  await page.goto('/profile');
  await expect(dogsSection(page)).toBeVisible();
}

async function addDog(page: Page, name: string): Promise<void> {
  const section = dogsSection(page);
  await section.getByRole('button', { name: 'Add a dog' }).click();
  const form = page.getByRole('form', { name: 'Add a dog' });
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Breed').selectOption({ label: 'Border Collie' });
  await form.getByLabel('Birth date (optional)').fill('2021-04-02');
  await form.getByLabel('Size').selectOption({ label: 'Medium' });
  await form.getByLabel('With other dogs').selectOption({ label: 'Friendly' });
  await form.getByText('Playful', { exact: true }).click();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(section.getByRole('article', { name })).toBeVisible();
}

test('the owner adds a dog, finds it after a reload, edits it and removes it', async ({ page }) => {
  await registerThroughForm(page, newOwner());
  await openProfile(page);
  await expect(dogsSection(page).getByText(/no dogs yet/i)).toBeVisible();

  await addDog(page, 'Biscuit');
  await page.reload();

  const card = dogsSection(page).getByRole('article', { name: 'Biscuit' });
  await expect(card).toContainText('Border Collie');
  await expect(card).toContainText('Medium');
  await expect(card).toContainText('Friendly with other dogs');
  await expect(card.getByRole('listitem')).toHaveText(['Playful']);

  await card.getByRole('button', { name: 'Edit Biscuit' }).click();
  const form = page.getByRole('form', { name: 'Edit Biscuit' });
  await form.getByLabel('Name').fill('Biscuit the Brave');
  await form.getByLabel('Size').selectOption({ label: 'Large' });
  await form.getByRole('button', { name: 'Save' }).click();
  const edited = dogsSection(page).getByRole('article', { name: 'Biscuit the Brave' });
  await expect(edited).toContainText('Large');
  await page.reload();
  await expect(edited).toContainText('Large');

  await edited.getByRole('button', { name: 'Remove Biscuit the Brave' }).click();
  await page
    .getByRole('alertdialog', { name: 'Remove Biscuit the Brave?' })
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect(edited).toHaveCount(0);
  await page.reload();
  await expect(dogsSection(page).getByText(/no dogs yet/i)).toBeVisible();
});

test('a dog name with markup is shown as plain text', async ({ page }) => {
  const markup = '<img src=x onerror=alert(1)><b>Rex</b>';
  await registerThroughForm(page, newOwner());
  await openProfile(page);

  await addDog(page, markup);
  await page.reload();

  const card = dogsSection(page).getByRole('article', { name: markup });
  await expect(card.getByRole('heading', { name: markup })).toHaveText(markup);
  await expect(card.locator('img, b')).toHaveCount(0);
});

test('a dog removed in another tab is "not found" when edited here, and leaves the list', async ({
  context,
  page,
}) => {
  await registerThroughForm(page, newOwner());
  await openProfile(page);
  await addDog(page, 'Luna');
  const other = await context.newPage();
  await openProfile(other);
  await dogsSection(other).getByRole('button', { name: 'Remove Luna' }).click();
  await other.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(dogsSection(other).getByRole('article', { name: 'Luna' })).toHaveCount(0);

  await dogsSection(page).getByRole('button', { name: 'Edit Luna' }).click();
  await page.getByRole('form', { name: 'Edit Luna' }).getByRole('button', { name: 'Save' }).click();

  await expect(dogsSection(page).getByRole('alert')).toHaveText(
    'Luna was already removed, maybe in another tab.',
  );
  await expect(dogsSection(page).getByRole('article', { name: 'Luna' })).toHaveCount(0);
  await expect(page.getByRole('form')).toHaveCount(0);
});

test('the dogs section runs without console errors or CSP violations', async ({ page }) => {
  const consoleErrors = recordConsoleErrors(page);
  const cspViolations = await recordCspViolations(page);
  await registerThroughForm(page, newOwner());
  await openProfile(page);

  await addDog(page, 'Pepper');

  expect(await cspViolations()).toEqual([]);
  expect(consoleErrors()).toEqual([]);
});
