-- Travel Trip Planner: database schema (PostgreSQL)
-- Running this file drops and recreates every table.

DROP TABLE IF EXISTS trip_companions;
DROP TABLE IF EXISTS trips;
DROP TABLE IF EXISTS transport_modes;
DROP TABLE IF EXISTS destinations;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS session;

-- Accounts. Passwords are stored only as bcrypt hashes.
CREATE TABLE users (
    user_id       SERIAL PRIMARY KEY,
    username      VARCHAR(30)  NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    display_name  VARCHAR(60)  NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Lookup table (seeded). Used to build the destination drop-downs.
CREATE TABLE destinations (
    destination_id SERIAL PRIMARY KEY,
    city           VARCHAR(60) NOT NULL,
    country        VARCHAR(60) NOT NULL,
    -- (country, city) rather than (city, country): same uniqueness rule, but this column order
    -- also matches the drop-down's ORDER BY country, city, so its index can return rows pre-sorted.
    UNIQUE (country, city)
);

-- Lookup table (seeded). Used to build the transport-mode drop-downs.
CREATE TABLE transport_modes (
    mode_id SERIAL PRIMARY KEY,
    name    VARCHAR(30) NOT NULL UNIQUE
);

-- MAIN TABLE (Requirement 1: insert / update / delete).
CREATE TABLE trips (
    trip_id        SERIAL PRIMARY KEY,
    owner_id       INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    destination_id INT NOT NULL REFERENCES destinations(destination_id),
    mode_id        INT NOT NULL REFERENCES transport_modes(mode_id),
    title          VARCHAR(100)  NOT NULL,
    start_date     DATE          NOT NULL,
    end_date       DATE          NOT NULL,
    budget         NUMERIC(10,2) NOT NULL,
    actual_cost    NUMERIC(10,2),            -- NULL until the trip has happened
    notes          TEXT          NOT NULL DEFAULT '',
    version        INT           NOT NULL DEFAULT 1,   -- bumped on every update
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date),
    CHECK (budget >= 0),
    CHECK (actual_cost IS NULL OR actual_cost >= 0)
);

-- SUPPORTING TABLE (many-to-many): which users travel on which trip.
-- Companions can view and edit the trip; only the owner can delete it.
CREATE TABLE trip_companions (
    trip_id INT NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    PRIMARY KEY (trip_id, user_id)
);

-- ---------------------------------------------------------------------------------------------
-- Indexes (besides the ones PostgreSQL creates automatically for PRIMARY KEY and UNIQUE).
-- Measurements with 200,000 trips: see "Indexes" in the README and server/db/explain-indexes.sql.
-- ---------------------------------------------------------------------------------------------

-- "Trips I own": My Trips list, the Report (all filters), opening/editing a trip.
-- start_date is included so the Report's date-range filter and ORDER BY start_date can also use it.
CREATE INDEX idx_trips_owner_start ON trips (owner_id, start_date);

-- "Trips I'm a companion on": same pages. The primary key (trip_id, user_id) can't help here
-- because user_id is its second column. Including trip_id makes this a covering index, so the
-- lookup is answered from the index alone (Index Only Scan). It also speeds up ON DELETE CASCADE
-- when a user is deleted.
CREATE INDEX idx_trip_companions_user ON trip_companions (user_id, trip_id);

-- Login sessions, used by express-session through connect-pg-simple (definition taken from
-- node_modules/connect-pg-simple/table.sql). Created here, not only by the server at start-up,
-- so that re-running this file while the server is up doesn't break logging in.
-- `sess` holds the session data as JSON, e.g. {"cookie": {...}, "userId": 1}.
CREATE TABLE session (
    sid    VARCHAR      NOT NULL PRIMARY KEY,
    sess   JSON         NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX idx_session_expire ON session (expire);   -- lets expired sessions be pruned quickly
