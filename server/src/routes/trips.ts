// Requirement 1: create, read, update, and delete trips (main table)
// together with their companions (supporting table trip_companions).
import type { Trip } from '@trip-planner/shared';
import express from 'express';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool, withTransaction, type Queryable } from '../db.js';
import { currentUserId, HttpError } from '../http.js';
import { requireLogin } from './auth.js';

const router = express.Router();
router.use(requireLogin);

// ---------- Input validation ----------

const MAX_MONEY = 99_999_999.99; // NUMERIC(10,2)
const emptyToNull = (v: unknown) => (v === '' || v === undefined ? null : v);
const isoDate = (label: string) => z.iso.date({ error: `${label} must be a valid date` });
const id = (label: string) =>
  z.coerce
    .number({ error: `Choose a ${label}` })
    .int()
    .positive(`Choose a ${label}`);

const tripSchema = z
  .object({
    title: z
      .string({ error: 'Title is required' })
      .trim()
      .min(1, 'Title is required')
      .max(100, 'Title can be at most 100 characters'),
    destinationId: id('destination'),
    modeId: id('transport mode'),
    startDate: isoDate('Start date'),
    endDate: isoDate('End date'),
    budget: z.coerce
      .number({ error: 'Budget must be a number' })
      .min(0, 'Budget cannot be negative')
      .max(MAX_MONEY, 'Budget is too large'),
    actualCost: z.preprocess(
      emptyToNull,
      z.coerce
        .number({ error: 'Actual cost must be a number' })
        .min(0, 'Actual cost cannot be negative')
        .max(MAX_MONEY, 'Actual cost is too large')
        .nullable(),
    ),
    notes: z.string().trim().max(2000, 'Notes can be at most 2000 characters').default(''),
    companionIds: z.array(z.coerce.number().int().positive()).max(50).default([]),
  })
  .refine((t) => t.endDate >= t.startDate, { message: 'End date cannot be before start date' });

const updateSchema = tripSchema.and(z.object({ version: z.coerce.number().int() }));
const tripIdSchema = z.coerce
  .number({ error: 'Invalid trip id' })
  .int('Invalid trip id')
  .positive('Invalid trip id');

// ---------- SQL ----------

// A user may see/edit a trip if they own it OR are listed as a companion. ($1 = user id)
// Written as a UNION of two lookups (rather than `owner_id = $1 OR EXISTS (...)`) so each half
// can use its own index: idx_trips_owner_start and idx_trip_companions_user (see schema.sql).
const CAN_ACCESS = `t.trip_id IN (
  SELECT trip_id FROM trips WHERE owner_id = $1
  UNION
  SELECT trip_id FROM trip_companions WHERE user_id = $1)`;

const TRIP_SELECT = `
  SELECT t.trip_id, t.title, t.start_date, t.end_date, t.budget, t.actual_cost, t.notes, t.version,
         t.owner_id, o.display_name AS owner_name,
         t.destination_id, d.city, d.country,
         t.mode_id, m.name AS mode_name,
         COALESCE(
           json_agg(json_build_object('user_id', cu.user_id, 'username', cu.username, 'display_name', cu.display_name)
                    ORDER BY cu.display_name) FILTER (WHERE cu.user_id IS NOT NULL),
           '[]') AS companions
  FROM trips t
  JOIN users o            ON o.user_id = t.owner_id
  JOIN destinations d     ON d.destination_id = t.destination_id
  JOIN transport_modes m  ON m.mode_id = t.mode_id
  LEFT JOIN trip_companions tc ON tc.trip_id = t.trip_id
  LEFT JOIN users cu           ON cu.user_id = tc.user_id`;

const TRIP_GROUP_BY = 'GROUP BY t.trip_id, o.user_id, d.destination_id, m.mode_id';

async function fetchTrip(db: Queryable, userId: number, tripId: number): Promise<Trip | undefined> {
  const { rows } = await db.query<Trip>(
    `${TRIP_SELECT} WHERE t.trip_id = $2 AND ${CAN_ACCESS} ${TRIP_GROUP_BY}`,
    [userId, tripId],
  );
  return rows[0];
}

/** Replaces a trip's companion list (the owner is never stored as their own companion). */
async function setCompanions(client: PoolClient, tripId: number, companionIds: number[]) {
  await client.query('DELETE FROM trip_companions WHERE trip_id = $1 AND NOT (user_id = ANY($2::int[]))', [
    tripId,
    companionIds,
  ]);
  await client.query(
    `INSERT INTO trip_companions (trip_id, user_id)
     SELECT $1, u.user_id FROM users u
     WHERE u.user_id = ANY($2::int[])
       AND u.user_id <> (SELECT owner_id FROM trips WHERE trip_id = $1)
     ON CONFLICT DO NOTHING`,
    [tripId, companionIds],
  );
}

// ---------- Routes ----------

// READ: all trips the user owns or is a companion on
router.get('/', async (req, res) => {
  const { rows } = await pool.query<Trip>(
    `${TRIP_SELECT} WHERE ${CAN_ACCESS} ${TRIP_GROUP_BY} ORDER BY t.start_date DESC`,
    [currentUserId(req)],
  );
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const trip = await fetchTrip(pool, currentUserId(req), tripIdSchema.parse(req.params.id));
  if (!trip) throw new HttpError(404, 'Trip not found');
  res.json(trip);
});

// INSERT: trip row + companion rows in one transaction
router.post('/', async (req, res) => {
  const userId = currentUserId(req);
  const trip = tripSchema.parse(req.body);

  const tripId = await withTransaction(
    async (client) => {
      const { rows } = await client.query<{ trip_id: number }>(
        `INSERT INTO trips (owner_id, destination_id, mode_id, title, start_date, end_date, budget, actual_cost, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING trip_id`,
        [
          userId,
          trip.destinationId,
          trip.modeId,
          trip.title,
          trip.startDate,
          trip.endDate,
          trip.budget,
          trip.actualCost,
          trip.notes,
        ],
      );
      const newId = rows[0]!.trip_id; // INSERT ... RETURNING always returns the new row
      await setCompanions(client, newId, trip.companionIds);
      return newId;
      // READ COMMITTED is enough: the trip is brand new, so no one else can be changing it, and the
      // foreign keys reject companions/destinations that don't exist (-> ROLLBACK of everything).
    },
    { isolation: 'READ COMMITTED' },
  );

  res.status(201).json(await fetchTrip(pool, userId, tripId));
});

// UPDATE: owner or companion. Optimistic locking: the client sends the version it loaded; if
// someone else saved in the meantime the version no longer matches and we return 409 instead
// of silently overwriting their changes (a "lost update").
router.put('/:id', async (req, res) => {
  const userId = currentUserId(req);
  const tripId = tripIdSchema.parse(req.params.id);
  const trip = updateSchema.parse(req.body);

  const outcome = await withTransaction(
    async (client) => {
      const { rowCount } = await client.query(
        `UPDATE trips t
       SET destination_id = $3, mode_id = $4, title = $5, start_date = $6, end_date = $7,
           budget = $8, actual_cost = $9, notes = $10,
           version = version + 1, updated_at = now()
       WHERE t.trip_id = $2 AND t.version = $11 AND ${CAN_ACCESS}`,
        [
          userId,
          tripId,
          trip.destinationId,
          trip.modeId,
          trip.title,
          trip.startDate,
          trip.endDate,
          trip.budget,
          trip.actualCost,
          trip.notes,
          trip.version,
        ],
      );
      if (rowCount === 0) {
        const existing = await fetchTrip(client, userId, tripId);
        return existing ? 'conflict' : 'not-found';
      }
      await setCompanions(client, tripId, trip.companionIds);
      return 'ok';
      // READ COMMITTED is enough here. If two people save the same trip at the same moment, the
      // second UPDATE waits for the first one's row lock; once the first commits, PostgreSQL
      // re-checks the second's WHERE clause against the NEW row, `version = $11` no longer
      // matches, 0 rows are updated, and we answer 409. Updating the trip row first also means
      // that row lock makes the companion changes of concurrent saves happen one after another.
    },
    { isolation: 'READ COMMITTED' },
  );

  if (outcome === 'not-found') throw new HttpError(404, 'Trip not found');
  if (outcome === 'conflict') {
    throw new HttpError(409, 'Someone else updated this trip while you were editing. Reload and try again.');
  }
  res.json(await fetchTrip(pool, userId, tripId));
});

// DELETE: owner only. trip_companions rows are removed by ON DELETE CASCADE.
router.delete('/:id', async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM trips WHERE trip_id = $1 AND owner_id = $2', [
    tripIdSchema.parse(req.params.id),
    currentUserId(req),
  ]);
  if (rowCount === 0) throw new HttpError(404, 'Trip not found, or you are not its owner');
  res.json({ ok: true });
});

export default router;
