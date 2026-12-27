import { readPostedStockMovements } from "../../services/inventory-movement/readPostedStockMovements";

export function fetchStockMovements(
  companyId: number,
  stockItemId: number,
  locationId: number | null,
  fromDate: string | null,
  toDate: string | null
) {
  return readPostedStockMovements({ companyId, stockItemId, locationId, fromDate, toDate, toDateExclusive: false });
}
export type { StockMovementTx } from "../../services/inventory-movement/fetchStockMovementRows";

/**
 * Month labels and calendar helpers used by the movement report.
 *
 * Declared at module scope so those handlers can live in separate modules;
 * they previously relied on closing over the register function's body.
 */
export const MONTH_NAMES_INV = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// Returns the calendar day immediately before the given YYYY-MM-DD date string.
export function dayBefore(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
