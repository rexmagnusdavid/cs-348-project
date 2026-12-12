// SQL injection attempts against the real API. Every value reaches PostgreSQL as a $n parameter,
// so these strings are treated as plain data and can never change what a query does.
import { expect, test } from '@playwright/test';
import { logIn } from './helpers';

const DROP_TABLE = "x'); DROP TABLE trips; --";

test('a trip title containing SQL is stored as plain text', async ({ page }) => {
  await logIn(page, 'alice');
  const destinations = (await (await page.request.get('/api/destinations')).json()) as {
    destination_id: number;
  }[];
  const modes = (await (await page.request.get('/api/transport-modes')).json()) as { mode_id: number }[];

  const created = await page.request.post('/api/trips', {
    data: {
      title: DROP_TABLE,
      destinationId: destinations[0]!.destination_id,
      modeId: modes[0]!.mode_id,
      startDate: '2027-01-10',
      endDate: '2027-01-12',
      budget: 100,
      actualCost: null,
      notes: "' OR '1'='1",
      companionIds: [],
    },
  });
  expect(created.status()).toBe(201);
  const trip = (await created.json()) as { trip_id: number; title: string; notes: string };
  expect(trip.title).toBe(DROP_TABLE); // stored exactly as typed
  expect(trip.notes).toBe("' OR '1'='1");

  // The trips table is still there, and the trip shows up like any other.
  const list = await page.request.get('/api/trips');
  expect(list.status()).toBe(200);
  expect(((await list.json()) as { title: string }[]).map((t) => t.title)).toContain(DROP_TABLE);

  expect((await page.request.delete(`/api/trips/${trip.trip_id}`)).status()).toBe(200);
});

test('the classic login bypass does not work', async ({ request }) => {
  const res = await request.post('/api/auth/login', {
    data: { username: "alice' --", password: "' OR '1'='1" },
  });
  expect(res.status()).toBe(401);
  expect(((await res.json()) as { error: string }).error).toBe('Invalid username or password');
});

test('SQL in the companion search finds nobody', async ({ page }) => {
  await logIn(page, 'alice');
  const res = await page.request.get(`/api/users/lookup?username=${encodeURIComponent("bob' OR '1'='1")}`);
  expect(res.status()).toBe(404);
});

test('SQL in a numeric id is rejected by validation before reaching the database', async ({ page }) => {
  await logIn(page, 'alice');
  const res = await page.request.get(`/api/trips/${encodeURIComponent('1 OR 1=1')}`);
  expect(res.status()).toBe(400);
  expect(((await res.json()) as { error: string }).error).toBe('Invalid trip id');
});
