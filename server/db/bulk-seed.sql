-- Bulk test data for measuring indexes (run AFTER db:init: `npm run db:bulk`).
--
-- With only the 13 sample trips, PostgreSQL scans whole tables no matter what (that's faster for
-- tiny tables), so EXPLAIN can't show what an index does. This adds a realistic amount of data:
-- 20,000 users, 200,000 trips, and ~300,000 companion rows. The demo users (alice, bob, ...)
-- keep their original trips, so the app still looks the same when you log in as them.
--
-- Bulk users can't log in (their password hash is a placeholder).

INSERT INTO users (username, password_hash, display_name)
SELECT 'bulk_user_' || i, 'not-a-real-hash', 'Bulk User ' || i
FROM generate_series(1, 20000) AS i;

-- Trips owned by bulk users, spread over 2020-2027, random destination/transport/budget.
INSERT INTO trips (owner_id, destination_id, mode_id, title, start_date, end_date, budget, actual_cost, notes)
SELECT owner_id, destination_id, mode_id, title, start_date, start_date + trip_length,
       budget, CASE WHEN random() < 0.6 THEN round((budget * (0.7 + random() * 0.6))::numeric, 2) END, ''
FROM (
    SELECT (SELECT min(user_id) FROM users WHERE username LIKE 'bulk_user_%') + floor(random() * 20000)::int AS owner_id,
           1 + floor(random() * (SELECT count(*) FROM destinations))::int AS destination_id,
           1 + floor(random() * (SELECT count(*) FROM transport_modes))::int AS mode_id,
           'Bulk trip ' || i AS title,
           DATE '2020-01-01' + floor(random() * 2900)::int AS start_date,
           floor(random() * 14)::int AS trip_length,
           round((200 + random() * 5000)::numeric, 2) AS budget
    FROM generate_series(1, 200000) AS i
) AS t;

-- Companions: 1 or 2 per bulk trip (~1.5 on average), never the owner, no duplicates.
INSERT INTO trip_companions (trip_id, user_id)
SELECT DISTINCT t.trip_id, c.user_id
FROM trips t
CROSS JOIN LATERAL (
    SELECT (SELECT min(user_id) FROM users WHERE username LIKE 'bulk_user_%') + floor(random() * 20000)::int AS user_id
    FROM generate_series(1, 1 + t.trip_id % 2)  -- 1 or 2 companions (alternating by trip)
) AS c
WHERE t.title LIKE 'Bulk trip %' AND c.user_id <> t.owner_id
ON CONFLICT DO NOTHING;

-- Afterwards, `npm run db:bulk` runs VACUUM ANALYZE on these tables: ANALYZE refreshes the
-- planner's statistics (it needs to know the tables are big now), and VACUUM updates the
-- visibility map, which index-only scans rely on. (VACUUM can't run inside this script's batch.)
