/**
 * A positive integer id written canonically (42 or "42"), else null.
 *
 * Request ids are checked in one place and then read again elsewhere with
 * parseInt or Number, which disagree on input such as "42junk", "1e2" or
 * "5890e-1" (Number reads 589, parseInt reads 5890). Accepting only the form
 * both read the same way keeps a check and the code it protects agreeing on
 * which row or company is meant.
 */
export function canonicalId(value: unknown): number | null {
  if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? value : null;
  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) {
    const id = Number(value);
    return Number.isSafeInteger(id) ? id : null;
  }
  return null;
}
