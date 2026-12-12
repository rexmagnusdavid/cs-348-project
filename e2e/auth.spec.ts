import { expect, test } from '@playwright/test';
import { logIn } from './helpers';

test('logged-out visitors are sent to /login, then back to the page they wanted', async ({ page }) => {
  await page.goto('/report');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Username').fill('alice');
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/report$/);
  await expect(page.getByRole('heading', { name: 'Trip Report' })).toBeVisible();
});

test('wrong password shows an error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Username').fill('alice');
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Invalid username or password')).toBeVisible();
});

test('sign up, log out, and the unknown-page screen', async ({ page }) => {
  const username = `e2e_${Date.now() % 1_000_000}`;
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Display name').fill('E2E Tester');
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page).toHaveURL(/\/trips$/);
  await expect(page.getByText('No trips yet')).toBeVisible();

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('users only see trips they own or are a companion on', async ({ page }) => {
  await logIn(page, 'alice');
  const cards = page.locator('main a[href^="/trips/"] [data-slot=card-title]');
  await expect(cards).toHaveCount(7); // wait for the trips to load
  const titles = await cards.allTextContents();
  // From the sample data: 4 owned by alice + 3 where she is a companion.
  expect(titles.sort()).toEqual(
    [
      'Japan summer trip',
      'Kyoto temples',
      'Northern lights',
      'Rome with family',
      'Ski trip',
      'Spring break in Paris',
      'Weekend in Chicago',
    ].sort(),
  );
  // ...and the API refuses someone else's trip directly.
  const res = await page.request.get('/api/trips/12'); // dave's "Tech conference"
  expect([403, 404]).toContain(res.status());
});
