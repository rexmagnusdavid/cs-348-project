-- Shows how the indexes are used, with real timings (EXPLAIN ANALYZE). For the Stage 3 demo.
--
--   npm run db:init && npm run db:bulk        (200,000 trips, so the indexes matter)
--   psql postgres://trip:trip@localhost:5432/tripplanner -f server/db/explain-indexes.sql
--
-- Look for "Index Scan" / "Index Only Scan" / "Bitmap Index Scan" vs "Seq Scan" (reads the whole
-- table), "Rows Removed by Filter" (rows read for nothing), and "Execution Time" at the bottom.

\pset pager off
SELECT user_id AS uid FROM users WHERE username = 'alice' \gset
\echo
\echo '=== 1. My Trips: trips alice owns or is a companion on (trips.ts, GET /api/trips) ==='
\echo '    Uses idx_trips_owner_start + idx_trip_companions_user, then trips_pkey for each trip.'
EXPLAIN (ANALYZE, COSTS OFF)
SELECT t.trip_id, t.title, t.start_date
FROM trips t
WHERE t.trip_id IN (SELECT trip_id FROM trips WHERE owner_id = :uid
                    UNION
                    SELECT trip_id FROM trip_companions WHERE user_id = :uid)
ORDER BY t.start_date DESC;

\echo
\echo '=== 1b. The same question written with OR + EXISTS (the original query) ==='
\echo '    The OR mixes a column test with a subquery, so every trip has to be read (Seq Scan).'
EXPLAIN (ANALYZE, COSTS OFF)
SELECT t.trip_id, t.title, t.start_date
FROM trips t
WHERE t.owner_id = :uid
   OR EXISTS (SELECT 1 FROM trip_companions c WHERE c.trip_id = t.trip_id AND c.user_id = :uid)
ORDER BY t.start_date DESC;

\echo
\echo '=== 2. Report: "Trips I own", start date in 2026 or later (report.ts) ==='
\echo '    Both owner_id and the start_date range are answered by idx_trips_owner_start.'
EXPLAIN (ANALYZE, COSTS OFF)
SELECT t.trip_id, t.title, t.start_date, t.budget
FROM trips t
WHERE t.owner_id = :uid AND t.start_date >= DATE '2026-01-01'
ORDER BY t.start_date;

\echo
\echo '=== 3. Report: "Trips I am a companion on" (report.ts) ==='
\echo '    Index Only Scan on idx_trip_companions_user: answered from the index alone, without'
\echo '    reading the table (needs a vacuumed table; db:bulk and autovacuum take care of that).'
EXPLAIN (ANALYZE, COSTS OFF)
SELECT t.trip_id, t.title
FROM trips t
WHERE t.trip_id IN (SELECT trip_id FROM trip_companions WHERE user_id = :uid);

\echo
\echo '=== 4. Log in / add a companion by username (auth.ts, lookups.ts) ==='
\echo '    Uses users_username_key, the index PostgreSQL creates for UNIQUE (username).'
EXPLAIN (ANALYZE, COSTS OFF)
SELECT user_id, username, display_name, password_hash FROM users WHERE username = 'alice';

\echo
\echo '=== 5. Destination drop-down (lookups.ts) ==='
\echo '    The UNIQUE (country, city) index matches ORDER BY country, city. With only ~20 rows'
\echo '    PostgreSQL may still prefer reading the tiny table and sorting it; both are instant.'
EXPLAIN (ANALYZE, COSTS OFF)
SELECT destination_id, city, country FROM destinations ORDER BY country, city;
