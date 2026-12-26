import { expect, newOwner, registerThroughForm, test } from './fixtures';
import { linkTo, waitForEmails } from './mailpit';

const NEW_PASSWORD = 'a brand new passphrase';

test('a new owner verifies their address from the emailed link', async ({ page }) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);
  const banner = page.getByRole('region', { name: 'Confirm your email' });
  await expect(banner).toBeVisible();

  const [email] = await waitForEmails(owner.email, 'Confirm your email');
  if (email === undefined) {
    throw new Error('no verification email');
  }
  const response = await page.goto(linkTo(email, '/verify-email'));

  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.getByText('Your email is verified.')).toBeVisible();
  // The token never stays in the address bar.
  expect(new URL(page.url()).hash).toBe('');
  await page.getByRole('link', { name: 'Continue to pawmap' }).click();
  await expect(page).toHaveURL('/home');
  await expect(banner).toBeHidden();
});

test('a verification link works once', async ({ page }) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);
  const [email] = await waitForEmails(owner.email, 'Confirm your email');
  if (email === undefined) {
    throw new Error('no verification email');
  }
  const link = linkTo(email, '/verify-email');
  await page.goto(link);
  await expect(page.getByText('Your email is verified.')).toBeVisible();

  // Opened again from the email, which is a new tab: the same URL in this tab would only be a
  // fragment change on the page the first visit left behind.
  const again = await page.context().newPage();
  await again.goto(link);

  await expect(again.locator('main').getByRole('alert')).toContainText(
    'This verification link is invalid or has expired.',
  );
});

test('resending sends a new link, counts down, and the old link stops working', async ({
  page,
}) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);
  const [first] = await waitForEmails(owner.email, 'Confirm your email');
  if (first === undefined) {
    throw new Error('no verification email');
  }

  await page.getByRole('button', { name: 'Resend email' }).click();

  await expect(page.getByText('Sent. Check your inbox.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Resend in \d+ s/ })).toBeDisabled();
  await waitForEmails(owner.email, 'Confirm your email', 2);
  await page.goto(linkTo(first, '/verify-email'));
  await expect(page.locator('main').getByRole('alert')).toContainText('invalid or has expired');
});

test('a forgotten password is reset from the emailed link; the old one stops working', async ({
  page,
}) => {
  const owner = newOwner();
  await registerThroughForm(page, owner);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/login');

  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL('/forgot-password');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText('If an account exists for that address');

  const [email] = await waitForEmails(owner.email, 'Reset your pawmap password');
  if (email === undefined) {
    throw new Error('no reset email');
  }
  const response = await page.goto(linkTo(email, '/reset-password'));
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page.getByLabel('New password')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await page.getByLabel('New password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText(/Your password was changed/)).toBeVisible();
  await waitForEmails(owner.email, 'Your pawmap password was changed');

  await page.getByRole('link', { name: 'Log in' }).click();
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.locator('form').getByRole('alert')).toHaveText('Invalid email or password');

  await page.getByLabel('Password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL('/home');
  // The reset link proved the mailbox, so the address counts as verified.
  await expect(page.getByRole('region', { name: 'Confirm your email' })).toBeHidden();
});

test('forgot password answers the same for an address without an account', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(newOwner().email);
  await page.getByRole('button', { name: 'Send reset link' }).click();

  await expect(page.getByRole('status')).toContainText('If an account exists for that address');
});
