import { eq, inArray } from "drizzle-orm";
import { stockItems, stockTransferVouchers, stockTransferItems, locations } from "@shared/schema";
import { db } from "../../db";

/** Stock-transfer lines of one voucher with their resolved source location
 * names. Returns [] when the voucher has no stock-transfer record or no lines.
 * Callers must authorize the voucher before invoking it. */
export async function loadStockTransferVoucherViewItems(voucherId: number) {
  const transferVoucher = await db.query.stockTransferVouchers.findFirst({
    where: eq(stockTransferVouchers.voucherId, voucherId),
  });
  if (!transferVoucher) return [];

  const transferItemsList = await db
    .select({
      id: stockTransferItems.id,
      transferId: stockTransferItems.transferId,
      stockItemId: stockTransferItems.stockItemId,
      sourceLocationId: stockTransferItems.sourceLocationId,
      quantity: stockTransferItems.quantity,
      rate: stockTransferItems.rate,
      totalAmount: stockTransferItems.totalAmount,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
    })
    .from(stockTransferItems)
    .leftJoin(stockItems, eq(stockTransferItems.stockItemId, stockItems.id))
    .where(eq(stockTransferItems.transferId, transferVoucher.id));
  if (transferItemsList.length === 0) return [];

  // Collect all location IDs we need to resolve
  const locationIdSet = new Set<number>();
  if (transferVoucher.sourceLocationId) locationIdSet.add(transferVoucher.sourceLocationId);
  for (const item of transferItemsList) {
    if (item.sourceLocationId) locationIdSet.add(item.sourceLocationId);
  }
  const locationIds = Array.from(locationIdSet);
  const locationRows =
    locationIds.length > 0
      ? await db
          .select({ id: locations.id, name: locations.name })
          .from(locations)
          .where(inArray(locations.id, locationIds))
      : [];
  const locationMap = new Map(locationRows.map((l) => [l.id, l.name]));
  const transferSourceName = transferVoucher.sourceLocationId
    ? (locationMap.get(transferVoucher.sourceLocationId) ?? "")
    : "";

  return transferItemsList.map((item) => ({
    ...item,
    sourceLocationName: item.sourceLocationId
      ? (locationMap.get(item.sourceLocationId) ?? transferSourceName)
      : transferSourceName,
  }));
}
