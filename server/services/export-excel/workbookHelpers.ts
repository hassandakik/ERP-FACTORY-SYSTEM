// Extracted from ./workbook.ts: shared helpers.
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { pool } from "../../db";

// ─────────────────────────────────────────────────────────────────────────────
// MEMORY-SAFE STREAMING WORKBOOK
// Fetches one sheet at a time, discards raw data before querying the next.
// Peak RAM = ExcelJS workbook + one dataset, instead of all datasets at once.
// ─────────────────────────────────────────────────────────────────────────────

const numericColumnsByRows = new WeakMap<object, ReadonlySet<string>>();

export function numericColumnsForRows(rows: readonly unknown[]): ReadonlySet<string> | undefined {
  return numericColumnsByRows.get(rows);
}

const failedLoads = new WeakSet<object>();

/** What the SUMMARY sheet says instead of a record count, so an empty sheet is not taken for "no records". */
export const NOT_EXPORTED = "NOT EXPORTED - could not be read";

/** True when these rows are empty because the query failed. */
export function loadFailed(rows: readonly unknown[]): boolean {
  return failedLoads.has(rows);
}

export async function qStream(sql: string, params: readonly string[] = []) {
  try {
    const r = await pool.query(sql, params.length ? [...params] : undefined);
    // PostgreSQL NUMERIC/DECIMAL OID 1700 is authoritative; text codes and bigint IDs stay untouched.
    numericColumnsByRows.set(
      r.rows,
      new Set((r.fields ?? []).filter((field) => field.dataTypeID === 1700).map((field) => field.name))
    );
    return r.rows;
  } catch (err: unknown) {
    logger.warn(`[ExportStream] Query warning: ${getErrorMessage(err)}`);
    const none: Record<string, unknown>[] = [];
    failedLoads.add(none);
    return none;
  }
}

export const EXPORT_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** User-facing message (already translated in the client catalogs). */
export const EXPORT_DATE_INVALID_MESSAGE = "Invalid date format. Use YYYY-MM-DD";

/**
 * Accepts only a real YYYY-MM-DD calendar date; anything else is rejected before SQL.
 * `field` names the offending input on the thrown error for logs.
 */
export function assertExportDate(value: string, field: string): string {
  const parsed = typeof value === "string" && EXPORT_DATE.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw Object.assign(new Error(EXPORT_DATE_INVALID_MESSAGE), { field });
  }
  return value;
}

/** The newest import log rows of company $1. A log row names its container, and the container its company. */
export const IMPORT_LOGS_SQL =
  "SELECT il.* FROM import_logs il JOIN containers c ON c.id = il.container_id WHERE c.company_id = $1 ORDER BY il.id DESC LIMIT 10000";
