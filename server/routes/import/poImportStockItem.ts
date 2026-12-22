import type { Request } from "express";
import { storage } from "../../storage";
import { FactoryTripPoReceiptError } from "./factoryDispatchPoImportReceipt";
import { getSessionCompanyId } from "../../lib/requestContext";
import type { poImportPoStep } from "./poImportPoStep";
import type { StockItem } from "@shared/schema";

/** The parts of a prepared import that an item lookup needs. */
type PoImportContext = {
  freshStockItems: StockItem[];
  factoryTripCheck: { identity: unknown; resolvedItems: Array<{ index: number; stockItemId: number }> };
  containerPreview: { items: Array<{ barcode?: string | null }> };
};
export async function resolveImportStockItem(
  req: Request,
  { freshStockItems, factoryTripCheck, containerPreview }: PoImportContext,
  item: ReturnType<typeof poImportPoStep>["poItems"][number]
) {
  // Re-lookup stock item by code/alias or name to get fresh ID (not stale preview data)
  let stockItemId = item.stockItemId;
  let stockItem = null;

  // Try code/alias first, then fall back to name
  if (item.barcode) {
    stockItem = await storage.getStockItemByCodeOrAlias(item.barcode, getSessionCompanyId(req));
  }
  if (!stockItem && item.itemName && !factoryTripCheck.identity) {
    stockItem = freshStockItems.find((si) => si.name === item.itemName);
  }

  verifyPinnedItem(factoryTripCheck, containerPreview, item, stockItem);
  if (stockItem) {
    stockItemId = stockItem.id;
  }
  return stockItemId;
}
function verifyPinnedItem(
  factoryTripCheck: PoImportContext["factoryTripCheck"],
  containerPreview: PoImportContext["containerPreview"],
  item: ReturnType<typeof poImportPoStep>["poItems"][number],
  stockItem: { id: number; deletedAt?: unknown } | null | undefined
) {
  const pinnedFactoryItem = factoryTripCheck.identity
    ? factoryTripCheck.resolvedItems.find((row) => containerPreview.items[row.index]?.barcode === item.barcode)
    : undefined;
  if (
    factoryTripCheck.identity &&
    (!stockItem || stockItem.deletedAt || stockItem.id !== pinnedFactoryItem?.stockItemId)
  ) {
    throw new FactoryTripPoReceiptError(
      "FD_PO_ARTICLE_CHANGED",
      "ERP article alias changed during import. Purchase may have partially posted; reconcile the pending receipt instead of retrying."
    );
  }
}
