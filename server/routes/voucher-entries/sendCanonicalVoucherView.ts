import { db } from "../../db";
import { stockItems, stockTransferVouchers, stockTransferItems, locations } from "@shared/schema";
import { eq, inArray } from "drizzle-orm";
import { loadVoucherViewEntries, type VoucherViewScope, type VoucherViewResponder } from "./loadVoucherViewEntries";
import { loadVoucherViewLineItems } from "./loadVoucherViewLineItems";

/** The one voucher-detail entry projection. Callers must authorize the scope
 * before invoking it; it never selects a company from request input. */
export async function sendCanonicalVoucherView(scope: VoucherViewScope, res: VoucherViewResponder) {
  const voucherViewEntriesResult = await loadVoucherViewEntries(scope, res);
  if (voucherViewEntriesResult.done) return voucherViewEntriesResult.value;
  const { id, voucher, entries } = voucherViewEntriesResult;

  const voucherViewLineItemsResult = await loadVoucherViewLineItems({ voucher, id, entries }, scope.role, res);
  if (voucherViewLineItemsResult.done) return voucherViewLineItemsResult.value;
  const { isPOSUser } = voucherViewLineItemsResult;

  // For Stock Transfer vouchers, get stock transfer items
  if (
    voucher.voucherType === "Stock Transfer" ||
    voucher.voucherType === "StockTransfer" ||
    voucher.voucherType === "Transfer"
  ) {
    const transferVoucher = await db.query.stockTransferVouchers.findFirst({
      where: eq(stockTransferVouchers.voucherId, id),
    });

    if (transferVoucher) {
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

      if (transferItemsList.length > 0) {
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

        const itemsWithDetails = transferItemsList.map((item) => {
          const itemSourceName = item.sourceLocationId
            ? (locationMap.get(item.sourceLocationId) ?? transferSourceName)
            : transferSourceName;
          return {
            id: item.id,
            voucherId: id,
            stockItemId: item.stockItemId,
            stockItemName: item.stockItemName || "Unknown Item",
            stockItemCode: item.stockItemCode || "-",
            quantity: item.quantity,
            rate: isPOSUser ? null : item.rate,
            debitAmount: "0",
            creditAmount: isPOSUser ? "0" : item.totalAmount,
            narration: isPOSUser
              ? `Transfer of ${item.quantity} x ${item.stockItemName || "Unknown Item"}`
              : `Transfer of ${item.quantity} x ${item.stockItemName || "Unknown Item"} @ ${item.rate}`,
            accountName: item.stockItemName || "Unknown Item",
            accountCode: item.stockItemCode || "-",
            isStockItem: true,
            totalAmount: isPOSUser ? null : item.totalAmount,
            sourceLocationName: itemSourceName,
          };
        });
        return res.json(itemsWithDetails);
      }
      // stockTransferVouchers record exists but no items — return empty array
      // (do NOT fall through to generic financial entries which show as 0-qty rows)
      return res.json([]);
    }
    // No stockTransferVouchers record found for this voucher — return empty array
    return res.json([]);
  }

  // SECURITY: Final fallback redaction for POS users - ensure no cost data leaks
  if (isPOSUser) {
    const redactedFallbackEntries = entries.map((entry: Record<string, unknown>) => ({
      ...entry,
      debitAmount: "0",
      creditAmount: "0",
      narration: entry.accountName || "Account entry",
    }));
    return res.json(redactedFallbackEntries);
  }

  return res.json(entries);
}
