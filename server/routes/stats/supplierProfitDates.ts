/**
 * Read-only ERP supplier profit bridge. Sales use the same recorded sales_items
 * figures and voucher dates as Sales Report. Receipt provenance is NOT proof
 * that a sale of a shared SKU came from one particular supplier.
 *
 * Stock / OTW are CURRENT snapshots, never reconstructed historical balances.
 * No write endpoints, accounting adjustments, or automatic balancing entries.
 */
export const positiveId = (value: unknown): number | null =>
  typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
const validDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export function getValidDateString(
  from: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | null,
  to: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | null
) {
  return (
    (from !== null && !validDate(from)) ||
    (to !== null && !validDate(to)) ||
    (typeof from === "string" && typeof to === "string" && from > to)
  );
}
