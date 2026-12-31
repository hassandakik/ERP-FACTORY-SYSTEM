import { businessToday } from "../../lib/dateUtils";

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface StatementWindow {
  rawStart: string | undefined;
  /** The requested end date; undefined for everything posted (the engine's rule). */
  effectiveEndDate: string | undefined;
  /** The client's today, kept for display (it no longer cuts the statement). */
  asOfDate: string;
  /** The server's business date: lines after it are flagged `futureDated`. */
  businessDate: string;
}

/** The server's business date (Beirut today), never the browser's. */
export function serverBusinessDate(): string {
  return businessToday();
}

function dateKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

/** The line's date, when it has one (`voucherDate`). */
function voucherDateOf(row: unknown): unknown {
  return typeof row === "object" && row !== null && "voucherDate" in row ? row.voucherDate : undefined;
}

/** Flags each line dated after `businessDate` (`futureDated: true`) and counts them. */
export function flagFutureDated<T>(rows: T[], businessDate: string): { rows: T[]; futureDatedCount: number } {
  let futureDatedCount = 0;
  const flagged = rows.map((row) => {
    if (dateKey(voucherDateOf(row)) > businessDate) {
      futureDatedCount += 1;
      return { ...row, futureDated: true as const };
    }
    return row;
  });
  return { rows: flagged, futureDatedCount };
}
