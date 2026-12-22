import { storage } from "../../storage";
import { db } from "../../db";
import { stockItemCodeAliases } from "@shared/schema";
type StockItems = Awaited<ReturnType<typeof storage.getAllStockItems>>;
type Groups = Awaited<ReturnType<typeof storage.getAllStockGroups>>;
type ImportItem = { Item_barcode: string; stockGroupCode?: string };

export async function findImportedStock(
  item: ImportItem,
  companyId: number,
  allStockItems: StockItems,
  barcodeItemMap: Map<string, StockItems[number]>,
  barcodeKey: string
) {
  // 1. Check session-local registry first (fastest, no DB hit)
  let stockItem = barcodeItemMap.get(barcodeKey) ?? null;

  // 2. If not seen this session, look up in DB (code field OR alias)
  if (!stockItem) {
    stockItem = (await storage.getStockItemByCodeOrAlias(item.Item_barcode, companyId)) ?? null;
    if (stockItem) barcodeItemMap.set(barcodeKey, stockItem);
  }

  // If stock item doesn't exist, create it
  if (!stockItem) {
    // ── Name-match check: if an existing item's NAME equals the
    //    uploaded barcode string, register the barcode as an alias
    //    and reuse that item instead of creating a duplicate. ─────
    const nameMatch = allStockItems.find((si) => si.name.trim().toLowerCase() === barcodeKey);

    if (nameMatch) {
      // Guard: only register alias if the barcode isn't already the
      // primary code of a *different* item (belt-and-suspenders check)
      const alreadyACode = allStockItems.find(
        (si) => si.id !== nameMatch.id && si.code.trim().toLowerCase() === barcodeKey
      );
      if (!alreadyACode) {
        await db
          .insert(stockItemCodeAliases)
          .values({
            stockItemId: nameMatch.id,
            aliasCode: item.Item_barcode.trim(),
            companyId,
          })
          .onConflictDoNothing();
      }
      stockItem = alreadyACode ?? nameMatch;
      barcodeItemMap.set(barcodeKey, stockItem);
    }
  }
  return stockItem;
}
export function matchStockGroup(allStockGroups: Groups, item: ImportItem) {
  let stockGroupId: number | null = null;

  // Normalize and try to extract prefix from Item_barcode
  const normalizedCode = item.Item_barcode.trim().toUpperCase();

  // Try 3-letter prefix first, then 2-letter (e.g., "UN259" -> "UN", "GCC123" -> "GCC")
  const prefixes = [];
  if (normalizedCode.length >= 3) prefixes.push(normalizedCode.substring(0, 3));
  if (normalizedCode.length >= 2) prefixes.push(normalizedCode.substring(0, 2));

  for (const prefix of prefixes) {
    const stockGroup = allStockGroups.find((sg) => sg.code.toUpperCase() === prefix);
    if (stockGroup) {
      stockGroupId = stockGroup.id;
      break; // Found a match, stop searching
    }
  }

  // Fall back to stockGroupCode column if provided and prefix didn't match
  if (!stockGroupId && item.stockGroupCode) {
    const stockGroup = allStockGroups.find(
      (sg) => (sg.code || "").toLowerCase() === (item.stockGroupCode || "").toLowerCase()
    );
    if (stockGroup) {
      stockGroupId = stockGroup.id;
    }
  }

  return stockGroupId;
}
