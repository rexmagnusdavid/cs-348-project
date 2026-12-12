// Demonstrates the app's transaction / isolation-level choices with two real database connections
// ("A" and "B", like two users' requests arriving at the same time).
//
//   npm run db:concurrency        (after npm run db:init; creates and removes its own demo data)
//
// Each scenario shows what goes wrong with the naive approach, then what the app actually does.
import pg from 'pg';

const DEMO_TITLE = 'Concurrency demo trip';
const DEMO_USER = 'demo_concurrency';

const connect = async () => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  return client;
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** True if the query is still blocked (waiting for another transaction's lock) after `ms`. */
async function isWaiting(query: Promise<unknown>, ms = 400): Promise<boolean> {
  let settled = false;
  query.then(
    () => (settled = true),
    () => (settled = true),
  );
  await sleep(ms);
  return !settled;
}

const say = (who: 'A' | 'B' | '=>', message: string) => console.log(`   ${who.padEnd(2)}  ${message}`);
const heading = (title: string) => console.log(`\n=== ${title}`);
const rows = (n: number | null) => `${n} row${n === 1 ? '' : 's'}`;

let alice = 0;
let destinationId = 0;
let modeId = 0;

async function newDemoTrip(db: pg.Client, budget = 1000): Promise<number> {
  const { rows } = await db.query<{ trip_id: number }>(
    `INSERT INTO trips (owner_id, destination_id, mode_id, title, start_date, end_date, budget)
     VALUES ($1, $2, $3, $4, '2027-06-01', '2027-06-05', $5) RETURNING trip_id`,
    [alice, destinationId, modeId, DEMO_TITLE, budget],
  );
  return rows[0]!.trip_id;
}

// ---------------------------------------------------------------------------------------------
// 1. The Report runs 3 queries. Do they see the same data?  -> REPEATABLE READ
// ---------------------------------------------------------------------------------------------
async function reportSnapshot(level: 'READ COMMITTED' | 'REPEATABLE READ') {
  heading(`1. Report while someone adds a trip, at ${level}`);
  const a = await connect();
  const b = await connect();
  try {
    await a.query(`BEGIN ISOLATION LEVEL ${level} READ ONLY`);
    const list = await a.query('SELECT trip_id FROM trips WHERE owner_id = $1', [alice]);
    say('A', `report query 1 (trip list): ${list.rowCount} trips`);

    await newDemoTrip(b);
    say('B', 'adds a trip for alice and COMMITs (autocommit)');

    const stats = await a.query<{ n: number }>('SELECT count(*)::int AS n FROM trips WHERE owner_id = $1', [
      alice,
    ]);
    say('A', `report query 2 (statistics): "Trips: ${stats.rows[0]!.n}"`);
    await a.query('COMMIT');

    if (list.rowCount === stats.rows[0]!.n) {
      say('=>', 'consistent: both queries read the same snapshot, so the page agrees with itself');
    } else {
      say('=>', 'INCONSISTENT: the list and the totals on the same page disagree');
    }
  } finally {
    await a.end();
    await b.end();
  }
}

// ---------------------------------------------------------------------------------------------
// 2. Two people save the same trip at once.  -> optimistic locking (version) at READ COMMITTED
// ---------------------------------------------------------------------------------------------
async function concurrentEdits(useVersionCheck: boolean) {
  heading(
    useVersionCheck
      ? '2b. Two people save the same trip: WITH the version check (what the app does)'
      : '2a. Two people save the same trip: WITHOUT a version check',
  );
  const setup = await connect();
  const tripId = await newDemoTrip(setup, 1000);
  await setup.end();

  const a = await connect();
  const b = await connect();
  try {
    await a.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await b.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    say('A', 'opened the trip: budget 1000, version 1');
    say('B', 'opened the trip: budget 1000, version 1');

    const versionCheck = useVersionCheck ? ' AND version = 1' : '';
    const update = `UPDATE trips SET budget = $2, version = version + 1 WHERE trip_id = $1${versionCheck}`;

    const updateA = await a.query(update, [tripId, 1500]);
    say('A', `saves budget 1500: ${rows(updateA.rowCount)} updated (A now holds the row lock)`);

    const updateB = b.query(update, [tripId, 1200]);
    if (await isWaiting(updateB)) say('B', "saves budget 1200: ...waiting for A's row lock");

    await a.query('COMMIT');
    say('A', 'COMMIT');
    const resultB = await updateB;
    say('B', `...lock released: ${rows(resultB.rowCount)} updated`);
    if (resultB.rowCount === 0) {
      say(
        'B',
        'the version had changed -> the app ROLLBACKs and answers 409 "Someone else updated this trip"',
      );
      await b.query('ROLLBACK');
    } else {
      await b.query('COMMIT');
      say('B', 'COMMIT');
    }

    const final = await a.query<{ budget: number }>('SELECT budget FROM trips WHERE trip_id = $1', [tripId]);
    say(
      '=>',
      useVersionCheck
        ? `final budget ${final.rows[0]!.budget}: A's save kept, B is told to reload instead of overwriting it`
        : `final budget ${final.rows[0]!.budget}: A's change was silently LOST (a "lost update")`,
    );
  } finally {
    await a.end();
    await b.end();
  }
}

// ---------------------------------------------------------------------------------------------
// 3. Why not REPEATABLE READ (or SERIALIZABLE) for edits?
// ---------------------------------------------------------------------------------------------
async function editAtRepeatableRead() {
  heading('3. The same race at REPEATABLE READ (why the app uses READ COMMITTED for edits)');
  const setup = await connect();
  const tripId = await newDemoTrip(setup, 1000);
  await setup.end();

  const a = await connect();
  const b = await connect();
  try {
    await b.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await b.query('SELECT budget FROM trips WHERE trip_id = $1', [tripId]); // B's snapshot starts here
    say('B', 'starts a REPEATABLE READ transaction and reads the trip');
    await a.query('UPDATE trips SET budget = 1500, version = version + 1 WHERE trip_id = $1', [tripId]);
    say('A', 'saves the trip and commits');
    try {
      await b.query(
        'UPDATE trips SET budget = 1200, version = version + 1 WHERE trip_id = $1 AND version = 1',
        [tripId],
      );
      say('B', 'update succeeded');
    } catch (err) {
      const e = err as { code?: string; message?: string };
      say('B', `ERROR ${e.code}: ${e.message}`);
      say('=>', 'the app would have to catch this and retry; at READ COMMITTED the version check');
      say('=>', 'simply finds 0 rows and answers a clean 409, with no retry logic needed');
    }
    await b.query('ROLLBACK');
  } finally {
    await a.end();
    await b.end();
  }
}

// ---------------------------------------------------------------------------------------------
// 4. Two password changes at once.  -> SELECT ... FOR UPDATE (pessimistic locking)
// ---------------------------------------------------------------------------------------------
async function passwordChange(useRowLock: boolean) {
  heading(
    useRowLock
      ? '4b. Two password changes at once: WITH SELECT ... FOR UPDATE (what the app does)'
      : '4a. Two password changes at once: WITHOUT a lock',
  );
  const setup = await connect();
  const { rows } = await setup.query<{ user_id: number }>(
    `INSERT INTO users (username, password_hash, display_name) VALUES ($1, 'OLD', 'Demo')
     ON CONFLICT (username) DO UPDATE SET password_hash = 'OLD' RETURNING user_id`,
    [DEMO_USER],
  );
  const userId = rows[0]!.user_id;
  await setup.end();
  const lock = useRowLock ? ' FOR UPDATE' : '';

  const a = await connect();
  const b = await connect();
  try {
    await a.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await b.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const readA = await a.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE user_id = $1${lock}`,
      [userId],
    );
    say('A', `checks the current password: stored "${readA.rows[0]!.password_hash}" matches`);

    const readB = b.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE user_id = $1${lock}`,
      [userId],
    );
    if (await isWaiting(readB)) say('B', "checks the current password: ...waiting for A's row lock");

    await a.query(`UPDATE users SET password_hash = 'NEW-A' WHERE user_id = $1`, [userId]);
    await a.query('COMMIT');
    say('A', 'saves "NEW-A" and COMMITs');

    const storedForB = (await readB).rows[0]!.password_hash;
    if (storedForB === 'OLD') {
      say('B', `reads "${storedForB}": matches, so B also saves "NEW-B" and COMMITs`);
      await b.query(`UPDATE users SET password_hash = 'NEW-B' WHERE user_id = $1`, [userId]);
      await b.query('COMMIT');
      say('=>', 'BOTH changes "succeeded" using the same old password; A\'s new password is silently gone');
    } else {
      say(
        'B',
        `reads "${storedForB}": no longer the old password -> "Current password is incorrect", ROLLBACK`,
      );
      await b.query('ROLLBACK');
      say('=>', 'only one change wins, and the other is told so');
    }
  } finally {
    await a.end();
    await b.end();
  }
}

// ---------------------------------------------------------------------------------------------
// 5. Two sign-ups with the same username at once.  -> UNIQUE constraint
// ---------------------------------------------------------------------------------------------
async function signupRace() {
  heading('5. Two people sign up as the same username at once (UNIQUE constraint)');
  const username = `${DEMO_USER}_signup`;
  const insert = `INSERT INTO users (username, password_hash, display_name) VALUES ($1, 'x', 'Demo')
                  ON CONFLICT (username) DO NOTHING RETURNING user_id`;
  const a = await connect();
  const b = await connect();
  try {
    await a.query('BEGIN');
    await b.query('BEGIN');
    const insertA = await a.query(insert, [username]);
    say('A', `INSERT "${username}": ${rows(insertA.rowCount)} (not committed yet)`);
    const insertB = b.query(insert, [username]);
    if (await isWaiting(insertB)) say('B', `INSERT "${username}": ...waiting on the UNIQUE index`);
    await a.query('COMMIT');
    say('A', 'COMMIT');
    say('B', `...${rows((await insertB).rowCount)} inserted -> the app answers 409 "That username is taken"`);
    await b.query('COMMIT');
    say('=>', 'the database itself guarantees one account per username, at any isolation level');
  } finally {
    await a.end();
    await b.end();
  }
}

// ---------------------------------------------------------------------------------------------
const db = await connect().catch((err: unknown) => {
  console.error(
    `Could not connect to PostgreSQL (${err instanceof Error ? err.message : String(err)}).\n` +
      'Is it running? On Arch: sudo systemctl status postgresql',
  );
  process.exit(1);
});
try {
  const found = await db.query<{ user_id: number }>(`SELECT user_id FROM users WHERE username = 'alice'`);
  if (!found.rows[0]) throw new Error('Sample data not found; run `npm run db:init` first.');
  alice = found.rows[0].user_id;
  destinationId = (await db.query<{ id: number }>('SELECT min(destination_id) AS id FROM destinations'))
    .rows[0]!.id;
  modeId = (await db.query<{ id: number }>('SELECT min(mode_id) AS id FROM transport_modes')).rows[0]!.id;

  await reportSnapshot('READ COMMITTED');
  await db.query('DELETE FROM trips WHERE title = $1', [DEMO_TITLE]);
  await reportSnapshot('REPEATABLE READ');
  await concurrentEdits(false);
  await concurrentEdits(true);
  await editAtRepeatableRead();
  await passwordChange(false);
  await passwordChange(true);
  await signupRace();
  console.log();
} catch (err) {
  console.error('Demo failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  // Remove everything the demo created.
  await db.query('DELETE FROM trips WHERE title = $1', [DEMO_TITLE]);
  await db.query('DELETE FROM users WHERE username LIKE $1', [`${DEMO_USER}%`]);
  await db.end();
}
