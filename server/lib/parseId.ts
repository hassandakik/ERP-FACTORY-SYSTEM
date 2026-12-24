/**
 * Safe integer ID parsers for Express route/query params.
 *
 * Rules:
 *  - parseId()         — value must be a positive integer; returns null for anything else
 *  - parseStrictId()   — the same, but only for plain digits: "01", " 5", "+5" and "1e3" are refused
 *  - parseOptionalId() — empty/null/undefined returns null (valid absence); non-empty must be a positive integer
 *
 * Using these guards at the top of every route handler prevents NaN from
 * reaching Drizzle/Postgres and turns bad input into a clean 400 response
 * instead of a confusing 500.
 */

export function parseId(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

/** For addresses that must have one spelling, so "01" and "1" cannot name the same record. */
export function parseStrictId(value: unknown): number | null {
  return typeof value === "string" && /^[1-9]\d*$/.test(value) ? parseId(value) : null;
}

export function parseOptionalId(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  return parseId(value);
}
