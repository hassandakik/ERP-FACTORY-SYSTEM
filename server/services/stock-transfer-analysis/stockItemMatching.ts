import { normalizeShopName } from "./loadOtwStockByItemHelpers";

export function resolveStockMatch(
  li: { poId: number; stockItemId: number; stockItemCode: string | null; itemName: string; quantity: string },
  byCode: Map<string, number>,
  byName: Map<string, number>
) {
  let stockItemId: number | null = li.stockItemId || null;
  if (!stockItemId && li.stockItemCode) {
    stockItemId = byCode.get(li.stockItemCode.trim().toLowerCase()) ?? null;
  }
  if (!stockItemId && li.itemName) {
    stockItemId = byName.get(normalizeShopName(li.itemName)) ?? null;
  }
  return stockItemId;
}
