import { expect, test } from '@playwright/test';
import { choose, createTrip, deleteTrip, logIn, newSession } from './helpers';

test('add, edit, and delete a trip (Requirement 1)', async ({ page }) => {
  await logIn(page, 'alice');
  const id = await createTrip(page, 'E2E trip', ['bob']);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Berlin, Germany')).toBeVisible();
  await expect(dialog.getByText('Bob Martinez')).toBeVisible();

  await dialog.getByRole('button', { name: 'Edit' }).click();
  await choose(page, 'Transport', 'Plane');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved "E2E trip"')).toBeVisible();
  await expect(dialog.locator('[data-slot=badge]', { hasText: 'Plane' })).toBeVisible();

  await deleteTrip(page, id);
  await expect(page.locator('main [data-slot=card-title]', { hasText: 'E2E trip' })).toHaveCount(0);
});

test('companions are added by exact username only', async ({ page }) => {
  await logIn(page, 'alice');
  await page.goto('/trips/new');
  const input = page.getByRole('dialog').getByLabel('Companions');
  const error = page.getByRole('dialog').locator('[data-slot=field-error]');

  await input.fill('bo'); // partial names don't match anyone
  await input.press('Enter');
  await expect(error).toHaveText('No user named @bo');
  await input.fill('alice');
  await input.press('Enter');
  await expect(error).toHaveText("That's you!");
  await input.fill('@Bob');
  await input.press('Enter');
  await expect(page.getByRole('dialog').getByText('@bob')).toBeVisible();
  // The old "list every user" endpoint doesn't exist.
  expect((await page.request.get('/api/users')).status()).toBe(404);
});

test('only the owner can delete; companions can edit', async ({ page }) => {
  await logIn(page, 'bob');
  await page.locator('main a', { hasText: 'Spring break in Paris' }).click(); // alice's trip
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expect(dialog.getByText('Only the owner can delete this trip.')).toBeVisible();
});

test('closing the form with unsaved edits asks first', async ({ page }) => {
  await logIn(page, 'alice');
  await page.goto('/trips/new');
  await page.getByRole('dialog').getByLabel('Title').fill('Unsaved');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('dialog').getByLabel('Title')).toHaveValue('Unsaved');

  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/\/trips$/);
});

test('two simultaneous saves of the same trip via the API: exactly one wins, the other gets 409', async ({
  page,
}) => {
  await logIn(page, 'alice');
  const id = await createTrip(page, 'API race trip');
  const trip = (await (await page.request.get(`/api/trips/${id}`)).json()) as {
    destination_id: number;
    mode_id: number;
    start_date: string;
    end_date: string;
    version: number;
  };
  const body = (budget: number) => ({
    title: 'API race trip',
    destinationId: trip.destination_id,
    modeId: trip.mode_id,
    startDate: trip.start_date,
    endDate: trip.end_date,
    budget,
    actualCost: null,
    notes: '',
    companionIds: [],
    version: trip.version, // both requests are based on the same version
  });

  const [first, second] = await Promise.all([
    page.request.put(`/api/trips/${id}`, { data: body(111) }),
    page.request.put(`/api/trips/${id}`, { data: body(222) }),
  ]);
  expect([first.status(), second.status()].sort()).toEqual([200, 409]);

  await page.goto('/trips');
  await deleteTrip(page, id);
});

test('simultaneous edits: the second save is caught and the user chooses (optimistic locking)', async ({
  page,
  browser,
}) => {
  await logIn(page, 'alice');
  const id = await createTrip(page, 'Conflict trip', ['bob']);
  const bob = await newSession(browser, 'bob');

  // Both open the edit form on the same version of the trip.
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await bob.page.goto(`/trips/${id}`);
  await bob.page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();

  // Bob saves first.
  await bob.page.getByRole('dialog').getByLabel('Budget ($)').fill('999');
  await bob.page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(bob.page.getByText('Saved "Conflict trip"')).toBeVisible();

  // Alice's save is rejected instead of silently overwriting Bob's change.
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Conflict trip (Alice)');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByText('Someone else changed this trip while you were editing')).toBeVisible();
  await expect(dialog.getByText('They changed: Budget.')).toBeVisible();

  // She loads Bob's version: his budget appears and her unsaved title edit is replaced.
  await dialog.getByRole('button', { name: 'Load their version' }).click();
  await expect(dialog.getByLabel('Budget ($)')).toHaveValue('999');
  await expect(dialog.getByLabel('Title')).toHaveValue('Conflict trip');

  await bob.context.close();
  await page.keyboard.press('Escape');
  await deleteTrip(page, id);
});
