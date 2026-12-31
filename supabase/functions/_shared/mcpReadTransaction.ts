/**
 * The only path from the connector to the database (issue #1558, phase 2).
 *
 * Each tool call opens one READ ONLY transaction with the grant's user as the
 * `authenticated` role, so Postgres RLS applies to every read. Service-role
 * clients are never used for tool data (spec D3, architecture 3):
 * `openPgPushTransaction` runs as service_role, which bypasses RLS, so only
 * its connection settings are copied here.
 */

import postgres from 'npm:postgres@3.4.7';

export type SqlTx = postgres.TransactionSql<Record<string, never>>;

export interface ReadGrant {
  user_id: string;
}

const STATEMENT_TIMEOUT = "set local statement_timeout = '5s'";

let pool: postgres.Sql | null = null;

/** One small pool per isolate. `prepare: false` keeps it safe behind the pooler. */
export function connectorDatabase(dbUrl: string): postgres.Sql {
  if (!pool) {
    pool = postgres(dbUrl, {
      max: 2,
      prepare: false,
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: () => {},
      // Weights, RPE and rep metrics are NUMERIC, which postgres.js returns as
      // strings. The tools promise numbers.
      types: {
        numeric: { to: 1700, from: [1700], serialize: String, parse: Number },
      },
    });
  }
  return pool;
}

/**
 * Runs `work` as the grant's user, read only, with a 5 second statement
 * timeout. The UTC timezone keeps timestamp text stable for cursors.
 * A write attempted inside `work` fails with 25006 (read_only_sql_transaction).
 */
export async function readAsGrant<T>(
  sql: postgres.Sql,
  grant: ReadGrant,
  work: (tx: SqlTx) => Promise<T>,
): Promise<T> {
  return await sql.begin('read only', async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: grant.user_id, role: 'authenticated' })}, true)`;
    await tx.unsafe(STATEMENT_TIMEOUT);
    await tx.unsafe("set local timezone = 'UTC'");
    await tx.unsafe('set local role authenticated');
    return await work(tx as unknown as SqlTx);
  }) as T;
}
