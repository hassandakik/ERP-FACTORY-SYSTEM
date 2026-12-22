// Extracted from ../../../routes/vouchers/sales-update/update.ts
import { assertStoredPairedCashOwnershipTx } from "../../retail/sackPairedCashPostingGuard";
import { vouchers } from "@shared/schema";
import { type ReplacementEntryTargets } from "../../accounting/voucher/voucherEntryReplacement";
import { syncStockAdjustmentInventoryTx } from "../../accounting/perpetualInventory/stockAdjustments";
import { rebalanceVoucherRoundingTx } from "../../accounting/engineRounding";
import { replaceVoucherEntries } from "./replaceVoucherEntries";
import type { DbTransaction } from "../../../db";
import type { Request } from "express";
export async function applyVoucherLineChangesTx(
  tx: DbTransaction,
  existingVoucher: typeof vouchers.$inferSelect,
  req: Request,
  replacementTargets: ReplacementEntryTargets[],
  state: { replacesEntries: boolean; wasOptional: boolean | null; willBeOptional: boolean | null }
) {
  const { replacesEntries, wasOptional, willBeOptional } = state;
  const id = existingVoucher.id;
  if (replacesEntries)
    await replaceVoucherEntries(tx, existingVoucher.companyId, id, replacementTargets, req.body.entries);

  // Phase 22 A (D3): an engine voucher keeps balancing exactly (ROUNDING line).
  if (replacesEntries && !willBeOptional) {
    await rebalanceVoucherRoundingTx(tx, { companyId: existingVoucher.companyId, voucherId: id });
  }

  if (replacesEntries || (wasOptional && !willBeOptional))
    await assertStoredPairedCashOwnershipTx(tx, existingVoucher.companyId, id);
  // Perpetual inventory (wave 8.3): a stock adjustment voucher carries its inventory line.
  await syncStockAdjustmentInventoryTx(tx, existingVoucher.companyId, id);
}
