// Recreates the database: runs db/schema.sql, inserts demo users, then runs db/seed.sql.
// Usage: npm run db:init
//
// In production (the cloud deployment) it also creates the app's own least-privilege database
// user, if APP_DB_USER / APP_DB_PASSWORD are set (see deploy/gcp.md).
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { pool } from './db.js';

// This DROPs every table. On the live site that would erase everyone's data, so in production
// it only runs when explicitly confirmed.
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DB_RESET !== 'yes') {
  console.error('Refusing to reset a production database. Set ALLOW_DB_RESET=yes if you really mean it.');
  process.exit(1);
}

const DEMO_PASSWORD = 'password123';
const DEMO_USERS: [username: string, displayName: string][] = [
  ['alice', 'Alice Chen'],
  ['bob', 'Bob Martinez'],
  ['carol', 'Carol Singh'],
  ['dave', 'Dave Okafor'],
];

const sqlDir = path.resolve(import.meta.dirname, '../db');
const readSql = (name: string) => fs.readFileSync(path.join(sqlDir, name), 'utf8');

const client = await pool.connect().catch((err: unknown) => {
  const code = (err as { code?: string }).code;
  if (code === 'ECONNREFUSED') {
    console.error(
      `Could not connect to PostgreSQL at ${process.env.DATABASE_URL ?? '(DATABASE_URL not set)'}.\n` +
        'Is the server running? On Arch: sudo systemctl status postgresql',
    );
  } else {
    console.error('Could not connect to PostgreSQL:', err instanceof Error ? err.message : err);
  }
  process.exit(1);
});
try {
  await client.query('BEGIN');
  await client.query(readSql('schema.sql'));

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const [username, displayName] of DEMO_USERS) {
    await client.query('INSERT INTO users (username, password_hash, display_name) VALUES ($1, $2, $3)', [
      username,
      hash,
      displayName,
    ]);
  }

  await client.query(readSql('seed.sql'));
  await grantAppUser(client);
  await client.query('COMMIT');
  const names = DEMO_USERS.map(([username]) => username).join(', ');
  console.log(`Database initialized. Demo users: ${names} (password: ${DEMO_PASSWORD})`);
} catch (err) {
  await client.query('ROLLBACK');
  console.error('Database init failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  client.release();
}

await pool.end();

/**
 * Least privilege: the web app connects as its own database user that can read/write rows but
 * can't create, alter or drop tables, and can only read the lookup tables. Even if an attacker
 * found a way to run SQL through the app, `DROP TABLE trips` would fail with "permission denied".
 *
 * Role names and passwords can't be $1 parameters in CREATE/ALTER ROLE (they're not ordinary
 * queries), so they're quoted with pg's escapeIdentifier / escapeLiteral instead.
 */
async function grantAppUser(db: pg.PoolClient) {
  const user = process.env.APP_DB_USER;
  const password = process.env.APP_DB_PASSWORD;
  if (!user) return; // local development: the app uses the owner account from .env
  if (!password) throw new Error('APP_DB_PASSWORD must be set together with APP_DB_USER');

  const role = pg.escapeIdentifier(user);
  const secret = pg.escapeLiteral(password);
  const { rowCount } = await db.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [user]);
  await db.query(`${rowCount ? 'ALTER' : 'CREATE'} ROLE ${role} WITH LOGIN PASSWORD ${secret}`);

  await db.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
  await db.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON users, trips, trip_companions, session TO ${role}`);
  await db.query(`GRANT SELECT ON destinations, transport_modes TO ${role}`);
  await db.query(`GRANT USAGE ON SEQUENCE users_user_id_seq, trips_trip_id_seq TO ${role}`); // SERIAL ids
  console.log(`App database user "${user}" can read/write rows only (no CREATE/ALTER/DROP).`);
}
