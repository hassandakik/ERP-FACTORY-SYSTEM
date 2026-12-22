// Extracted from ../../../routes/vouchers/sales-update/optional.ts
import { type DbTransaction } from "../../../db";
import { vouchers } from "@shared/schema";
import { recalculateClosedPosShiftForOptionalToggleTx } from "../../pos/posOptionalShift";
import { syncPurchaseOrderGitForVoucherTx } from "../../accounting/perpetualInventory/stockReceipts";
import { syncStockAdjustmentInventoryTx } from "../../accounting/perpetualInventory/stockAdjustments";
import { syncFactoryInvoiceForChargeVoucherTx } from "../../accounting/perpetualInventory/factoryInvoice";

export async function syncOptionalVoucherTx(
  tx: DbTransaction,
  lockedVoucher: Pick<typeof vouchers.$inferSelect, "shiftId" | "voucherType" | "companyId">,
  companyId: number,
  id: number
) {
  await recalculateClosedPosShiftForOptionalToggleTx(tx, {
    companyId: lockedVoucher.companyId,
    shiftId: lockedVoucher.shiftId,
    voucherType: lockedVoucher.voucherType,
  });
  // Perpetual inventory (wave 8.2): an optional PO voucher is not in transit.
  await syncPurchaseOrderGitForVoucherTx(tx, companyId, id);
  // Perpetual inventory (wave 8.3): an optional stock adjustment carries no inventory line.
  await syncStockAdjustmentInventoryTx(tx, companyId, id);
  // Perpetual inventory (wave 8.4): an order whose charge this voucher carries re-syncs its invoice journal.
  await syncFactoryInvoiceForChargeVoucherTx(tx, companyId, id);
}
