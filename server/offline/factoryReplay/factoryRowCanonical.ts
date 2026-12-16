/**
 * Full offline mode (Phase E): one row reduced to the form a PC's copy and the
 * cloud compare. A factory request's replay is held when a row it changes was
 * changed in the cloud since the PC copied it; this decides "changed".
 *
 * Left out: when a row was written (created/updated stamps differ between the
 * PC's write and the cloud's replay of it) and the secret columns the cloud
 * never sends a PC (config/pc-sync-table-policy.json "redact"). The PC's own
 * ids inside its row are replaced by the cloud ids they became before the
 * comparison.
 */
import { loadPcSyncPolicy } from "../pcSync/tablePolicy.mjs";

const VOLATILE = new Set(["created_at", "updated_at", "modified_at", "last_modified_at", "last_updated_at"]);
export const PC_LOCAL_ID_BASE = 1_000_000_000;
const MAX_ID = 2_147_483_647;

let redact: Record<string, string[]> | null = null;
function redactedColumns(table: string): readonly string[] {
  redact ??= loadPcSyncPolicy().redact ?? {};
  return redact[table] ?? [];
}

/** A number (or numeric text) in the range a PC gives the rows it creates. */
export function localIdOf(value: unknown): number | null {
  const n =
    typeof value === "number" ? value : typeof value === "string" && /^\d{10}$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n >= PC_LOCAL_ID_BASE && n <= MAX_ID ? n : null;
}

/** Replaces each PC id found in `value` (any depth) by the cloud id it became, keeping numbers as numbers and text as text. */
export function translateLocalIds<T>(value: T, map: ReadonlyMap<number, number>): T {
  if (Array.isArray(value)) return value.map((entry) => translateLocalIds(entry, map)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [key, translateLocalIds(entry, map)])
    ) as T;
  }
  const local = localIdOf(value);
  const cloud = local === null ? undefined : map.get(local);
  if (cloud === undefined) return value;
  return (typeof value === "string" ? String(cloud) : cloud) as T;
}

/** Every PC id found in `value`, at any depth. */
export function collectLocalIds(value: unknown, out: Set<number> = new Set()): Set<number> {
  if (Array.isArray(value)) value.forEach((entry) => collectLocalIds(entry, out));
  else if (value && typeof value === "object") Object.values(value).forEach((entry) => collectLocalIds(entry, out));
  else {
    const local = localIdOf(value);
    if (local !== null) out.add(local);
  }
  return out;
}

/** The row as compared: sorted keys, without write stamps and secret columns. */
export function canonicalFactoryRow(table: string, row: Record<string, unknown>): string {
  const skip = new Set([...VOLATILE, ...redactedColumns(table)]);
  const kept = Object.keys(row)
    .filter((key) => !skip.has(key))
    .sort()
    .map((key) => [key, row[key] ?? null]);
  return JSON.stringify(kept);
}
