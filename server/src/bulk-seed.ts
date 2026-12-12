// Adds bulk test data (20k users, 200k trips, ~300k companions) for measuring indexes.
// Usage: npm run db:init && npm run db:bulk
import fs from 'node:fs';
import path from 'node:path';
import { pool } from './db.js';

const sql = fs.readFileSync(path.resolve(import.meta.dirname, '../db/bulk-seed.sql'), 'utf8');
const started = Date.now();
try {
  await pool.query(sql);
  // Separate statement: VACUUM can't run inside a multi-statement batch (see bulk-seed.sql).
  await pool.query('VACUUM ANALYZE users, trips, trip_companions, destinations, transport_modes');
  const { rows } = await pool.query<{ users: number; trips: number; companions: number }>(
    `SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM trips)::int AS trips,
            (SELECT count(*) FROM trip_companions)::int AS companions`,
  );
  const r = rows[0]!;
  console.log(
    `Bulk data loaded in ${((Date.now() - started) / 1000).toFixed(1)}s: ` +
      `${r.users} users, ${r.trips} trips, ${r.companions} companion rows.`,
  );
} catch (err) {
  console.error('Bulk load failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
