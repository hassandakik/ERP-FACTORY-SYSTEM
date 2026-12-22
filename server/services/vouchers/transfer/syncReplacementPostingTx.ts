// Extracted from ../../../routes/vouchers/transfer/with-entries-parts.ts
import { assertStoredPairedCashOwnershipTx } from "../../retail/sackPairedCashPostingGuard";
import { type DbTransaction } from "../../../db";
import { rebalanceVoucherRoundingTx } from "../../accounting/engineRounding";
import { syncFactoryChargeVoucherEditTx } from "../../../routes/vouchers/transfer/factoryChargeVoucherSync";
import { vouchers } from "@shared/schema";
import { syncContainerChargeVoucherEditTx } from "../../containers/offload-lifecycle/charge-voucher-sync";
import { MoneyDecimal } from "../../../lib/money";
import { syncStockAdjustmentInventoryTx } from "../../accounting/perpetualInventory/stockAdjustments";

export async function syncReplacementPostingTx(
  tx: DbTransaction,
  existingVoucher: typeof vouchers.$inferSelect,
  updatedVoucher: typeof vouchers.$inferSelect,
  newAmount: InstanceType<typeof MoneyDecimal>
) {
  const id = existingVoucher.id;
  // Perpetual inventory (wave 8.3): a stock adjustment voucher carries its inventory line.
  await syncStockAdjustmentInventoryTx(tx, existingVoucher.companyId, id);

  // Phase 22 A (D3): an engine voucher balances exactly; the rounding
  // remainder of the new lines goes to its ROUNDING line.
  await finalizeReplacementEntriesTx(tx, existingVoucher.companyId, id);

  // Phase 22 (B), PE10: the order-charge and container-charge syncs commit
  // with the edit (they used to run after it, on the pool).
  // An edited duty/transport/office charge voucher re-prices the offloaded bales.
  await syncContainerChargeVoucherEditTx(tx, {
    companyId: existingVoucher.companyId,
    voucherNumber: existingVoucher.voucherNumber,
    oldTotal: existingVoucher.optional ? 0 : existingVoucher.totalAmount,
    newTotal: updatedVoucher.optional ? 0 : updatedVoucher.totalAmount,
  });
  await syncFactoryChargeVoucherEditTx(tx, {
    companyId: existingVoucher.companyId,
    voucher: existingVoucher,
    description: updatedVoucher.description,
    newAmount,
  });
}
async function finalizeReplacementEntriesTx(tx: DbTransaction, companyId: number, id: number) {
  await rebalanceVoucherRoundingTx(tx, { companyId: companyId, voucherId: id });
  await assertStoredPairedCashOwnershipTx(tx, companyId, id);
}
