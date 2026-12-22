import { pool } from "../../db";

/** Lightweight state query used by scheduler ticks without loading export libraries. */
export async function hasTodayExportSucceeded(): Promise<boolean> {
  try {
    const r = await pool.query(`
      SELECT id FROM daily_export_runs
       WHERE run_type = 'scheduled'
         AND status   IN ('success', 'partial_failed')
         AND started_at >= NOW() - INTERVAL '23 hours'
       LIMIT 1
    `);
    return (r.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Lightweight state query used by scheduler ticks without loading export libraries. */
export async function isTodayExportRunning(): Promise<boolean> {
  try {
    const r = await pool.query(`
      SELECT id FROM daily_export_runs
       WHERE run_type = 'scheduled'
         AND status   = 'running'
         AND started_at >= NOW() - INTERVAL '23 hours'
       LIMIT 1
    `);
    return (r.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}
