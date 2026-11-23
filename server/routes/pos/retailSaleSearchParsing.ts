/** Shared Retail sale search/export interpretation; no DB access or posting logic. */

/** Accept 123, #123 and R-000123; reject arbitrary barcodes and unsafe integers. */
export function normalizeRetailReceiptNumber(value: string): number | null {
  const cleaned = value.trim().replace(/^#/, "").replace(/^r-?/i, "");
  if (!/^\d+$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  // retail_pos_sales.id is a PostgreSQL signed 32-bit integer.
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2147483647 ? parsed : null;
}

/** Interpret a day as UTC start/end, retaining the existing Retail search semantics. */
export function parseRetailSaleSearchDate(value: string | undefined, endOfDay: boolean): Date | null {
  if (typeof value !== "string" || !value) return null;
  const parsed = new Date(
    value.length <= 10 ? `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z` : value
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
