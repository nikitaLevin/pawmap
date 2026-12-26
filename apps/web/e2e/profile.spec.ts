import {
  expect,
  newOwner,
  recordConsoleErrors,
  recordCspViolations,
  registerThroughForm,
  test,
} from './fixtures';

test('the owner edits their profile over GraphQL and it survives a reload', async ({ page }) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Profile' })
    .click();
  await expect(page).toHaveURL('/profile');
  await expect(page.getByRole('heading', { name: owner.name })).toBeVisible();
  // In `main`: the verify-email banner above it shows the address too.
  await expect(page.getByRole('main').getByText(owner.email)).toBeVisible();

  await page.getByRole('button', { name: 'Edit profile' }).click();
  await page.getByLabel('Name').fill('Sam the walker');
  await page.getByLabel('About you').fill('Two dogs.\n<b>Early</b> walks.');
  await page.getByText('Hiking', { exact: true }).click();
  await page.getByText('Dog parks', { exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('heading', { name: 'Sam the walker' })).toBeVisible();
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Sam the walker' })).toBeVisible();
  const bio = page.getByTestId('profile-bio');
  // Plain text: the markup is shown, not rendered.
  await expect(bio).toHaveText('Two dogs.\n<b>Early</b> walks.');
  await expect(bio.locator('b')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Interests' }).getByRole('listitem')).toHaveText([
    'Hiking',
    'Dog parks',
  ]);
});

test('the profile’s theme switch changes the app’s theme and keeps it', async ({ page }) => {
  await registerThroughForm(page, newOwner());
  await page.goto('/profile');

  const appearance = page.getByRole('region', { name: 'Appearance' });
  await appearance.getByRole('radio', { name: 'Dark' }).click();

  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expect(
    page.getByRole('region', { name: 'Appearance' }).getByRole('radio', { name: 'Dark' }),
  ).toBeChecked();
});

test('the profile page loads without console errors or CSP violations', async ({ page }) => {
  const consoleErrors = recordConsoleErrors(page);
  const cspViolations = await recordCspViolations(page);
  await registerThroughForm(page, newOwner());

  await page.goto('/profile');
  await expect(page.getByRole('button', { name: 'Edit profile' })).toBeVisible();

  expect(await cspViolations()).toEqual([]);
  expect(consoleErrors()).toEqual([]);
});
