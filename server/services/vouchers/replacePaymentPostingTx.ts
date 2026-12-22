// Extracted from ../../routes/vouchers/centralPaymentReceiptLifecycleRoute.ts
import { and, eq } from "drizzle-orm";
import { voucherEntries, vouchers } from "@shared/schema";
import { applyEmployeeBalanceDeltasTx } from "../accounting/employeeBalancePosting";
import { syncContainerChargeVoucherEditTx } from "../containers/offload-lifecycle/charge-voucher-sync";
import { rebalanceVoucherRoundingTx } from "../accounting/engineRounding";
import { replaceVoucherEntriesTx } from "../accounting/replaceVoucherEntriesTx";
import { type CentralPaymentReceiptBody } from "../../routes/vouchers/buildLegacyPaymentReceiptEditTarget";
import { buildPaymentReceiptEditRequest } from "./buildPaymentReceiptEditRequest";
import type { DbTransaction } from "../../db";
export async function replacePaymentPostingTx(
  tx: DbTransaction,
  lockedVoucher: typeof vouchers.$inferSelect,
  body: CentralPaymentReceiptBody,
  built: Awaited<ReturnType<typeof buildPaymentReceiptEditRequest>>
) {
  const { companyId, id: voucherId } = lockedVoucher;
  const oldEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));

  await applyEmployeeBalanceDeltasTx({
    tx,
    companyId,
    entries: oldEntries,
    direction: "reverse",
    missingEmployeeBehavior: "skip",
  });

  // Preserve the legacy edit contract: voucher currency/exchangeRate are not
  // rewritten by this endpoint; submitted currency metadata is used for the
  // replacement entry normalization and historical base total.
  const [updatedVoucher] = await tx
    .update(vouchers)
    .set({
      voucherType: body.voucherType,
      voucherDate: built.request.voucher.voucherDate,
      description: built.request.voucher.description ?? null,
      totalAmount: built.request.voucher.totalAmount,
      optional: false,
      effectiveDate: built.request.voucher.effectiveDate ?? null,
    })
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .returning();

  // Only changed lines are rewritten, so an untouched protected line stays put.
  const insertedEntries = await replaceVoucherEntriesTx(tx, voucherId, built.request.entries);

  await applyEmployeeBalanceDeltasTx({
    tx,
    companyId,
    entries: insertedEntries,
    direction: "apply",
    missingEmployeeBehavior: "throw",
  });
  // Phase 22 A (D3): an engine voucher balances exactly (ROUNDING line).
  await rebalanceVoucherRoundingTx(tx, { companyId, voucherId });

  // An edited duty/transport/office charge voucher re-prices the offloaded bales.
  await syncContainerChargeVoucherEditTx(tx, {
    companyId,
    voucherNumber: lockedVoucher.voucherNumber,
    oldTotal: lockedVoucher.totalAmount,
    newTotal: updatedVoucher.totalAmount,
  });
  return updatedVoucher;
}
