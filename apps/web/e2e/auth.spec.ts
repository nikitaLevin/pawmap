import { expect, newOwner, registerThroughForm, test } from './fixtures';

test('a new owner registers and lands on home', async ({ page }) => {
  await registerThroughForm(page, newOwner());
});

test('a reload keeps the owner signed in (refresh cookie)', async ({ page }) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);

  await page.reload();

  await expect(page.getByRole('heading', { name: `Hi, ${owner.name}` })).toBeVisible();
});

test('a signed-out visitor logs in and returns to the page they asked for', async ({ page }) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/login');

  await page.goto('/home');
  await expect(page).toHaveURL('/login?next=%2Fhome');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page).toHaveURL('/home');
  await expect(page.getByRole('heading', { name: `Hi, ${owner.name}` })).toBeVisible();
});

test('wrong credentials show the API’s message', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(newOwner().email);
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL('/login');
});
