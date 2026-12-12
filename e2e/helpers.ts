import { expect, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'password123'; // password of the sample users (alice, bob, carol, dave)

export async function logIn(page: Page, username: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/trips$/);
}

/** A separate browser session (its own cookies), logged in as `username`. */
export async function newSession(browser: Browser, username: string) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await logIn(page, username);
  return { context, page };
}

/** Picks an option in a shadcn/Radix Select (it's not a native <select>). */
export async function choose(page: Page, label: string, option: string) {
  await page.getByRole('dialog').getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Picks a day in one of our date pickers, e.g. pickDate(page, 'Start date', 'Friday, November 20th, 2026'). */
export async function pickDate(page: Page, buttonId: string, dayLabel: RegExp) {
  await page.locator(`#${buttonId}`).click();
  const calendar = page.locator('[data-slot=popover-content][data-state=open]');
  await calendar.getByRole('button', { name: dayLabel }).first().click();
  await expect(calendar).toBeHidden();
}

/** Fills and submits the "New trip" pop-up; returns once the new trip's details are shown. */
export async function createTrip(page: Page, title: string, companions: string[] = []) {
  await page.goto('/trips/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill(title);
  await choose(page, 'Destination', 'Berlin, Germany');
  await choose(page, 'Transport', 'Train');
  // Days of the month currently shown by the calendar (works whatever today's date is).
  await pickDate(page, 'startDate', /\b10(st|nd|rd|th)\b/);
  await pickDate(page, 'endDate', /\b12(st|nd|rd|th)\b/);
  await dialog.getByLabel('Budget ($)').fill('700');
  for (const name of companions) {
    await dialog.getByLabel('Companions').fill(name);
    await dialog.getByLabel('Companions').press('Enter');
    await expect(dialog.getByText(`@${name}`)).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Add trip' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: title })).toBeVisible();
  return page.url().split('/').pop()!; // the new trip's id
}

export async function deleteTrip(page: Page, tripId: string) {
  await page.goto(`/trips/${tripId}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete trip' }).click();
  await expect(page).toHaveURL(/\/trips$/);
}
