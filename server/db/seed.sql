-- Sample data. Users are inserted by db/init.js first (passwords need bcrypt hashing).

INSERT INTO destinations (city, country) VALUES
    ('Paris', 'France'), ('Rome', 'Italy'), ('Barcelona', 'Spain'), ('London', 'United Kingdom'),
    ('Amsterdam', 'Netherlands'), ('Berlin', 'Germany'), ('Tokyo', 'Japan'), ('Kyoto', 'Japan'),
    ('Seoul', 'South Korea'), ('Bangkok', 'Thailand'), ('Sydney', 'Australia'), ('Cancun', 'Mexico'),
    ('Mexico City', 'Mexico'), ('Toronto', 'Canada'), ('Vancouver', 'Canada'), ('New York', 'United States'),
    ('Chicago', 'United States'), ('San Francisco', 'United States'), ('Denver', 'United States'),
    ('Reykjavik', 'Iceland'), ('Shanghai', 'China');

INSERT INTO transport_modes (name) VALUES
    ('Plane'), ('Train'), ('Car'), ('Bus'), ('Ferry'), ('Bicycle');

-- Helper: look up ids by natural key so this file doesn't depend on SERIAL values.
INSERT INTO trips (owner_id, destination_id, mode_id, title, start_date, end_date, budget, actual_cost, notes)
SELECT u.user_id, d.destination_id, m.mode_id, t.title, t.start_date::date, t.end_date::date, t.budget, t.actual_cost, t.notes
FROM (VALUES
    ('alice', 'Paris',         'Plane', 'Spring break in Paris',    '2026-03-14', '2026-03-21', 2200, 2450,  'Louvre + day trip to Versailles'),
    ('alice', 'Chicago',       'Train', 'Weekend in Chicago',       '2026-04-10', '2026-04-12',  400,  360,  'Amtrak from Lafayette'),
    ('alice', 'Tokyo',         'Plane', 'Japan summer trip',        '2026-06-01', '2026-06-14', 4000, 3820,  ''),
    ('alice', 'Denver',        'Car',   'Ski trip',                 '2026-12-27', '2027-01-02', 1200, NULL,  'Planned'),
    ('bob',   'Rome',          'Plane', 'Rome with family',         '2026-05-20', '2026-05-30', 3000, 3300,  ''),
    ('bob',   'New York',      'Bus',   'NYC concert weekend',      '2026-02-06', '2026-02-09',  600,  540,  ''),
    ('bob',   'Toronto',       'Car',   'Road trip to Toronto',     '2026-08-02', '2026-08-07',  900,  980,  ''),
    ('carol', 'Barcelona',     'Plane', 'Barcelona study abroad',   '2026-01-05', '2026-01-20', 3500, 3100,  ''),
    ('carol', 'Kyoto',         'Train', 'Kyoto temples',            '2026-06-08', '2026-06-12', 1000,  950,  'Shinkansen from Tokyo'),
    ('carol', 'Reykjavik',     'Plane', 'Northern lights',          '2027-02-10', '2027-02-15', 2500, NULL,  'Planned'),
    ('dave',  'Cancun',        'Plane', 'Beach week',               '2026-03-15', '2026-03-22', 1800, 2100,  ''),
    ('dave',  'San Francisco', 'Plane', 'Tech conference',          '2026-09-15', '2026-09-18', 1500, 1420,  ''),
    ('dave',  'Vancouver',     'Ferry', 'Island hopping',           '2026-07-10', '2026-07-16', 1300, 1250,  '')
) AS t(username, city, mode, title, start_date, end_date, budget, actual_cost, notes)
JOIN users u           ON u.username = t.username
JOIN destinations d    ON d.city = t.city
JOIN transport_modes m ON m.name = t.mode;

INSERT INTO trip_companions (trip_id, user_id)
SELECT tr.trip_id, u.user_id
FROM (VALUES
    ('Spring break in Paris', 'bob'),
    ('Spring break in Paris', 'carol'),
    ('Japan summer trip',     'carol'),
    ('Ski trip',              'dave'),
    ('Rome with family',      'alice'),
    ('Kyoto temples',         'alice'),
    ('Beach week',            'bob'),
    ('Northern lights',       'alice'),
    ('Northern lights',       'dave')
) AS c(title, username)
JOIN trips tr ON tr.title = c.title
JOIN users u  ON u.username = c.username;
