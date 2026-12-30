/**
 * Full offline mode: the PC's own records (rows it created offline) that a
 * request names. The cloud translates them when the request is replayed, so
 * one whose own entry the cloud refused could never be applied and would hold up
 * every later entry: it is refused on the PC instead.
 */
import type { PoolClient } from "pg";

const NAMES_UNSENT_RECORD = "OFFLINE_PC_LOCAL_NAMES_UNSENT_RECORD";

export async function namedPcRecords(client: PoolClient, candidates: readonly number[]): Promise<number[]> {
  if (!candidates.length) return [];
  const { rows } = await client.query(
    `SELECT v, bool_or(o.status = 'refused') AND NOT bool_or(o.status <> 'refused') AS refused
       FROM unnest($1::bigint[]) AS v
       LEFT JOIN pc_local.outbox o ON o.local_ref = v OR strpos(o.envelope::text, v::text) > 0
      WHERE EXISTS (SELECT 1 FROM pc_local.id_slots s
                     WHERE v >= 1000000000 + s.slot::bigint * 1000000
                       AND v < 1000000000 + (s.slot::bigint + 1) * 1000000)
      GROUP BY v`,
    [candidates]
  );
  if (rows.some((row) => row.refused === true)) throw new Error(NAMES_UNSENT_RECORD);
  return rows.map((row) => Number(row.v));
}

/** Written by almost every request about the request itself; nothing a person saved. */
const REQUEST_RECORDS = [
  "accounting_posting_requests",
  "audit_log",
  "factory_row_history_baselines",
  "idempotency_keys",
  "rate_limit_counters",
  "scheduler_job_leases",
  "session",
  "temporary_server_data",
  "user_activity_log",
  "user_presence",
];

/** True when this transaction wrote to a table this PC's copy does not follow. */
export async function wroteElsewhere(client: PoolClient): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM pg_stat_xact_user_tables t
        WHERE t.schemaname = 'public' AND t.n_tup_ins + t.n_tup_upd + t.n_tup_del > 0
          AND t.relname <> ALL ($1::text[])
          AND NOT EXISTS (SELECT 1 FROM pc_local.state s WHERE t.relname::text = ANY (s.tables))
     ) AS wrote`,
    [REQUEST_RECORDS]
  );
  return rows[0]?.wrote === true;
}
