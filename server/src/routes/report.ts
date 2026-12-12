// Requirement 2: filtered trip report with summary statistics.
import type { DestinationBreakdown, ReportResponse, ReportStats, ReportTrip } from '@trip-planner/shared';
import express from 'express';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import { currentUserId } from '../http.js';
import { requireLogin } from './auth.js';

const router = express.Router();
router.use(requireLogin);

// Every filter is optional; an empty string means "no filter".
const blankToUndefined = (v: unknown) => (v === '' ? undefined : v);
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const filterSchema = z.object({
  role: z.enum(['all', 'owned', 'companion'], { error: 'Invalid trip filter' }).default('all'),
  destinationId: optional(
    z.coerce.number({ error: 'Invalid destination' }).int().positive('Invalid destination'),
  ),
  modeId: optional(
    z.coerce.number({ error: 'Invalid transport mode' }).int().positive('Invalid transport mode'),
  ),
  startFrom: optional(z.iso.date({ error: '"Start date from" must be a valid date' })),
  startTo: optional(z.iso.date({ error: '"Start date to" must be a valid date' })),
  budgetMin: optional(z.coerce.number({ error: 'Budget min must be a number' }).min(0)),
  budgetMax: optional(z.coerce.number({ error: 'Budget max must be a number' }).min(0)),
});

type Filters = z.infer<typeof filterSchema>;

// The only column names and operators that can ever appear in the generated SQL. Because they're
// TypeScript literal types, passing anything else (e.g. a string from the request) won't compile.
type FilterColumn = 't.destination_id' | 't.mode_id' | 't.start_date' | 't.budget';
type FilterOperator = '=' | '>=' | '<=';

/**
 * Builds the WHERE clause. User input is NEVER concatenated into the SQL text: the text only
 * contains the fixed column names/operators above and placeholders ($2, $3, ...), while each
 * value goes into `params` and is sent to PostgreSQL separately.
 */
function buildFilter(userId: number, f: Filters) {
  const params: unknown[] = [userId];
  const conditions: string[] = [];
  const add = (column: FilterColumn, operator: FilterOperator, value: unknown) => {
    params.push(value);
    conditions.push(`${column} ${operator} $${params.length}`);
  };

  // Which trips: ones I own, ones I'm a companion on, or both. Each lookup uses an index
  // (idx_trips_owner_start, idx_trip_companions_user); "both" is a UNION of the two so that
  // both indexes can be used (an OR with a subquery forces a scan of every trip).
  const owned = 'SELECT trip_id FROM trips WHERE owner_id = $1';
  const joined = 'SELECT trip_id FROM trip_companions WHERE user_id = $1';
  if (f.role === 'owned') conditions.push('t.owner_id = $1');
  else if (f.role === 'companion') conditions.push(`t.trip_id IN (${joined})`);
  else conditions.push(`t.trip_id IN (${owned} UNION ${joined})`);

  if (f.destinationId !== undefined) add('t.destination_id', '=', f.destinationId);
  if (f.modeId !== undefined) add('t.mode_id', '=', f.modeId);
  if (f.startFrom !== undefined) add('t.start_date', '>=', f.startFrom);
  if (f.startTo !== undefined) add('t.start_date', '<=', f.startTo);
  if (f.budgetMin !== undefined) add('t.budget', '>=', f.budgetMin);
  if (f.budgetMax !== undefined) add('t.budget', '<=', f.budgetMax);

  return { where: conditions.join(' AND '), params };
}

router.get('/', async (req, res) => {
  const filters = filterSchema.parse(req.query);
  const { where, params } = buildFilter(currentUserId(req), filters);

  // All three queries run in ONE transaction at REPEATABLE READ, so they read the same snapshot
  // of the database. Otherwise a trip saved by someone else between two of the queries could
  // make the list and the totals disagree (e.g. 7 rows listed but "Trips: 8").
  // READ ONLY: a report never writes, and the database will enforce that.
  const body = await withTransaction(
    async (client): Promise<ReportResponse> => {
      // 1) The matching trips
      const trips = await client.query<ReportTrip>(
        `SELECT t.trip_id, t.title, d.city, d.country, m.name AS mode_name,
              t.start_date, t.end_date, (t.end_date - t.start_date + 1) AS days,
              t.budget, t.actual_cost, o.display_name AS owner_name
       FROM trips t
       JOIN destinations d    ON d.destination_id = t.destination_id
       JOIN transport_modes m ON m.mode_id = t.mode_id
       JOIN users o           ON o.user_id = t.owner_id
       WHERE ${where}
       ORDER BY t.start_date`,
        params,
      );

      // 2) Summary statistics over the same trips
      //    (AVG/SUM ignore NULL actual_cost, i.e. trips that haven't happened yet)
      const stats = await client.query<ReportStats>(
        `SELECT COUNT(*)::int                                          AS trip_count,
              ROUND(AVG(t.end_date - t.start_date + 1), 1)::float    AS avg_days,
              SUM(t.budget)::float                                   AS total_budget,
              SUM(t.actual_cost)::float                              AS total_cost,
              ROUND(AVG(t.actual_cost), 2)::float                    AS avg_cost,
              ROUND(AVG(t.actual_cost / (t.end_date - t.start_date + 1)), 2)::float AS avg_cost_per_day,
              COUNT(*) FILTER (WHERE t.actual_cost > t.budget)::int  AS over_budget_count
       FROM trips t
       WHERE ${where}`,
        params,
      );

      // 3) Breakdown by destination
      const byDestination = await client.query<DestinationBreakdown>(
        `SELECT d.city, d.country,
              COUNT(*)::int                                          AS trip_count,
              ROUND(AVG(t.end_date - t.start_date + 1), 1)::float    AS avg_days,
              SUM(t.budget)::float                                   AS total_budget,
              SUM(t.actual_cost)::float                              AS total_cost,
              ROUND(AVG(t.actual_cost), 2)::float                    AS avg_cost,
              COUNT(*) FILTER (WHERE t.actual_cost > t.budget)::int  AS over_budget_count
       FROM trips t
       JOIN destinations d ON d.destination_id = t.destination_id
       WHERE ${where}
       GROUP BY d.destination_id
       ORDER BY trip_count DESC, d.city`,
        params,
      );

      return {
        trips: trips.rows,
        stats: stats.rows[0]!, // an aggregate query without GROUP BY always returns one row
        byDestination: byDestination.rows,
      };
    },
    { isolation: 'REPEATABLE READ', readOnly: true },
  );
  res.json(body);
});

export default router;
