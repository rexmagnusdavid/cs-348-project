import { expect, test } from '@playwright/test';
import { logIn } from './helpers';

test('filters are applied, kept in the URL, and restored with Back (Requirement 2)', async ({ page }) => {
  await logIn(page, 'alice');
  await page.getByRole('link', { name: 'Report' }).click();
  const rows = page.locator('[data-slot=card]', { hasText: 'Matching trips' }).locator('tbody tr');
  await expect(rows).toHaveCount(7);

  await page.getByRole('combobox', { name: 'Transport' }).click();
  await page.getByRole('option', { name: 'Plane', exact: true }).click();
  await page.getByRole('button', { name: 'Run report' }).click();
  await expect(page).toHaveURL(/\/report\?modeId=\d+$/);
  await expect(rows).toHaveCount(4);
  const tripsStat = page
    .locator('[data-slot=card][data-size=sm]')
    .filter({ has: page.getByText('Trips', { exact: true }) });
  await expect(tripsStat).toContainText('4');

  // The URL can be reloaded/bookmarked...
  await page.reload();
  await expect(rows).toHaveCount(4);
  await expect(page.getByRole('combobox', { name: 'Transport' })).toHaveText('Plane');

  // ...and Back returns to the unfiltered report.
  await page.goBack();
  await expect(page).toHaveURL(/\/report$/);
  await expect(rows).toHaveCount(7);
});

test('invalid filter values are rejected by the server', async ({ page }) => {
  await logIn(page, 'alice');
  await page.goto('/report?destinationId=1%20OR%201%3D1'); // an injection attempt in the URL
  await expect(page.getByText('Invalid destination')).toBeVisible();
});
