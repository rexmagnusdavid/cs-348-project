import pg from 'pg';

// Return DATE columns as plain 'YYYY-MM-DD' strings instead of JS Date objects
// (avoids time-zone shifts when the dates are shown in the browser).
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);
// Return NUMERIC columns (budget, costs) as JS numbers.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value: string) => Number(value));

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  // Keep the number of connections small: the smallest Cloud SQL machine allows only ~25 in
  // total, and each Cloud Run instance has its own pool.
  max: Number(process.env.PG_POOL_MAX ?? 10),
});

/** Anything we can run a query on: the pool itself or a client checked out for a transaction. */
export type Queryable = pg.Pool | pg.PoolClient;

export type IsolationLevel = 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE';

interface TransactionOptions {
  /**
   * How much the transaction is shielded from other transactions committing at the same time.
   * READ COMMITTED (PostgreSQL's default): each statement sees data committed before IT started.
   * REPEATABLE READ: every statement sees one snapshot, taken at the transaction's first query.
   * SERIALIZABLE: as if transactions ran one at a time (can fail with errors that must be retried).
   */
  isolation?: IsolationLevel;
  /** READ ONLY: the database rejects any write (a safety net for read-only work like reports). */
  readOnly?: boolean;
}

// Only these fixed strings ever reach the SQL text (never user input).
const ISOLATION_SQL: Record<IsolationLevel, string> = {
  'READ COMMITTED': 'READ COMMITTED',
  'REPEATABLE READ': 'REPEATABLE READ',
  SERIALIZABLE: 'SERIALIZABLE',
};

/**
 * Runs fn(client) inside a transaction: COMMIT on success, ROLLBACK on any error.
 * Every query in fn must use `client` (the transaction lives on that one connection).
 */
export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
  { isolation = 'READ COMMITTED', readOnly = false }: TransactionOptions = {},
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${ISOLATION_SQL[isolation]}${readOnly ? ' READ ONLY' : ''}`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
