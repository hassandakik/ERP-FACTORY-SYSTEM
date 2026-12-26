/** Names each row of a stock transfer import that cannot be imported, and why. */
import { listRowErrors } from "../../lib/rowErrors";

interface TransferRow {
  rowNum?: unknown;
  barcode?: unknown;
  stockItemId?: unknown;
  sourceLocationId?: unknown;
  quantity?: unknown;
  error?: unknown;
}

function problemWith(row: TransferRow): string | null {
  if (row.error) return String(row.error);
  if (!row.stockItemId) return "the item was not found";
  if (!row.sourceLocationId) return "the source location is missing";
  return row.quantity ? null : "the quantity is missing";
}

/** The message to answer with, or null when every row is good. */
export function transferRowErrors(rows: readonly TransferRow[]): string | null {
  const errors = rows.flatMap((row, index) => {
    const problem = problemWith(row);
    if (!problem) return [];
    const barcode = row.barcode ? ` (${String(row.barcode)})` : "";
    return [`Row ${Number(row.rowNum) || index + 1}${barcode}: ${problem}`];
  });
  return errors.length > 0 ? `Correct these rows and import again. ${listRowErrors(errors)}` : null;
}
