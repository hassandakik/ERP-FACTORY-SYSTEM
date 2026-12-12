import { toInventoryDecimal } from "../../../lib/inventoryMath";
import type { PosEditSaleItemInput, SalesItemRow } from "./posEditSaleTypes";

/** Keep the booked issue and its cost when an edit does not change stock.
 * Legacy sales without exact relief remain on the existing reversal path:
 * their COGS allocation must be evaluated over the whole original sale.
 */
export function matchUnchangedPosEditLines<T extends Pick<SalesItemRow, "id" | "stockItemId" | "quantity" | "valueMoved">>(
  oldLines: readonly T[], incoming: readonly PosEditSaleItemInput[], locationChanged: boolean
): Map<PosEditSaleItemInput, T> {
  const result = new Map<PosEditSaleItemInput, T>();
  if (locationChanged || oldLines.some(row => row.valueMoved == null || toInventoryDecimal(row.valueMoved).isNegative())) return result;
  const used = new Set<number>();
  const reserved = new Set(incoming.filter(line => line.id != null && line.id > 0).map(line => line.id));
  for (const line of incoming) {
    const matches = oldLines.filter(row => !used.has(row.id) && row.stockItemId === line.stockItemId
      && toInventoryDecimal(row.quantity).eq(toInventoryDecimal(line.quantity))
      && (line.id != null && line.id > 0 ? row.id === line.id : !reserved.has(row.id)));
    if (matches.length !== 1) continue;
    result.set(line, matches[0]);
    used.add(matches[0].id);
  }
  return result;
}
