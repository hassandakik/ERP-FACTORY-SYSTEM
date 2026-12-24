import { withPropertiesRentalEntryNames } from "../../services/rental/rentalVoucherTenantRead";
import { loadStockTransferVoucherViewItems } from "../../services/inventory/loadStockTransferVoucherViewItems";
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
    // [] when there is no stockTransferVouchers record or it has no items:
    // do NOT fall through to generic financial entries which show as 0-qty rows.
    const transferItemsList = await loadStockTransferVoucherViewItems(id);
    const itemsWithDetails = transferItemsList.map((item) => ({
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
      ...(!isPOSUser && item.extraCost != null ? { extraCost: item.extraCost, transferCosts: item.transferCosts } : {}),
      sourceLocationName: item.sourceLocationName,
    }));
    return res.json(itemsWithDetails);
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

  return res.json(await withPropertiesRentalEntryNames(scope.companyId, voucher, entries));
}
