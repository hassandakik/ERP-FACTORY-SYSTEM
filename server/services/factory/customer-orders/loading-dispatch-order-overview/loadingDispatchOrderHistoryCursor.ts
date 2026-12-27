/**
 * Opaque activity-history cursor: the last entry's exact timestamp (to the
 * microsecond, as PostgreSQL stores it), id and source, scoped by the caller
 * to one company and order.
 */
interface Cursor {
  at: string;
  id: string;
  source: "P" | "F" | "C";
}
export function readCursor(value: string | null): Cursor | null {
  if (!value) return null;
  if (value.length > 256) throw new Error("HISTORY_CURSOR_INVALID");
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw new Error("HISTORY_CURSOR_INVALID");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("HISTORY_CURSOR_INVALID");
  const c = raw as Record<string, unknown>;
  if (
    c.version !== 1 ||
    typeof c.at !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/.test(c.at) ||
    Number.isNaN(Date.parse(c.at)) ||
    typeof c.id !== "string" ||
    !/^[1-9]\d{0,18}$/.test(c.id) ||
    !["P", "F", "C"].includes(String(c.source))
  ) {
    throw new Error("HISTORY_CURSOR_INVALID");
  }
  return { at: c.at, id: c.id, source: c.source as Cursor["source"] };
}
export function cursorFor(r: Record<string, unknown>): string {
  return Buffer.from(
    JSON.stringify({ version: 1, at: String(r.cursorAt), id: String(r.id), source: String(r.source) }),
    "utf8"
  ).toString("base64url");
}
