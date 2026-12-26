// Extracted from ./containerHelpers.ts
import { logger } from "../../lib/logger";
import { vouchers, voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import { usdLineAmounts } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../../services/factory/factoryVoucherCorrection";
import type Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import type { resolveIntercoParentVoucher } from "./resolveIntercoParentVoucher";
import { type IntercoFreightOpts, type SyncIntercoResult } from "./resolveIntercoParentVoucher";

import { differsByMoreThanTolerance } from "../../services/containers/poAmounts";
import {
  insertVoucherEntriesTx,
  updateVoucherEntryTx,
} from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import { deleteVoucherEntriesTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
export { differsByMoreThanTolerance } from "../../services/containers/poAmounts";
export async function updateIntercoParentVoucherAmount(
  {
    parentVoucher,
    recoveredUnnamedLegacy,
    nums,
    parentCompanyId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof resolveIntercoParentVoucher>>, { done: false }>,
    "parentVoucher" | "recoveredUnnamedLegacy" | "nums" | "parentCompanyId"
  >,
  dbOrTx: DatabaseOrTransaction,
  gross: Decimal,
  freightOpts: IntercoFreightOpts | undefined,
  hasFreight: boolean,
  freight: Decimal,
  containerNumber: string | undefined,
  amountStr: string,
  tx: DbTransaction,
  intercoTotal: Decimal
): Promise<SyncIntercoResult> {
  const parentEntries = await dbOrTx
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, parentVoucher.id));

  const oldAmount = toMoney(parentVoucher.totalAmount);
  const oldAmountStr = oldAmount.toFixed(2);

  // Check whether an update is needed (idempotent)
  const totalMismatch = differsByMoreThanTolerance(oldAmount, gross);
  let freightEntryMissing = false;
  let freightNarrationMismatch = false;
  if (freightOpts && hasFreight) {
    const fe = parentEntries.find(
      (e) => e.ledgerAccountId === freightOpts.freightParentAccountId && toMoney(e.creditAmount).greaterThan(0)
    );
    freightEntryMissing = !fe || differsByMoreThanTolerance(toMoney(fe.creditAmount), freight);
    if (fe && containerNumber) {
      freightNarrationMismatch = !(fe.narration || "").includes(containerNumber);
    }
  }
  const staleFreightEntries = !hasFreight
    ? parentEntries.filter((entry) => toMoney(entry.creditAmount).gt(0) && /^Freight - /i.test(entry.narration ?? ""))
    : [];
  if (
    !totalMismatch &&
    !freightEntryMissing &&
    !freightNarrationMismatch &&
    staleFreightEntries.length === 0 &&
    !recoveredUnnamedLegacy
  ) {
    return { found: true, updated: false, voucherId: parentVoucher.id, amount: amountStr, oldAmount: oldAmountStr };
  }

  logger.info(
    `[syncIntercoParentVoucher] PO(s) ${nums.join(", ")}: voucher #${parentVoucher.id} ${oldAmountStr} → ${amountStr}`
  );

  // Phase 22 (C), G4: an audited open-period edit of the posted parent
  // voucher; refused (409: reverse and re-post) in a closed period.
  const parentVoucherId = parentVoucher.id;
  await editPostedFactoryVoucherTx(
    tx,
    { companyId: parentCompanyId, voucherIds: [parentVoucherId], reason: "interco-parent-voucher-resync" },
    async () => {
      await tx
        .update(vouchers)
        .set({
          totalAmount: amountStr,
          ...(recoveredUnnamedLegacy ? { description: `${containerNumber} - PO ${nums[0]}` } : {}),
        })
        .where(eq(vouchers.id, parentVoucherId));
      if (recoveredUnnamedLegacy) {
        for (const entry of parentEntries) {
          await updateVoucherEntryTx(tx, entry.id, { narration: `PO ${nums[0]} - Container ${containerNumber}` });
        }
      }

      if (freightOpts && hasFreight) {
        await applySplitFreightTx(tx, parentEntries, freightOpts, {
          intercoTotal,
          freight,
          amountStr,
          parentVoucherId,
          nums,
          containerNumber,
        });
      } else {
        await removeFreightSplitTx(tx, parentEntries, staleFreightEntries, amountStr);
      }
    }
  );

  return { found: true, updated: true, voucherId: parentVoucher.id, amount: amountStr, oldAmount: oldAmountStr };
}

async function applySplitFreightTx(
  tx: DbTransaction,
  parentEntries: (typeof voucherEntries.$inferSelect)[],
  freightOpts: IntercoFreightOpts,
  details: {
    intercoTotal: Decimal;
    freight: Decimal;
    amountStr: string;
    parentVoucherId: number;
    nums: string[];
    containerNumber?: string;
  }
) {
  const { intercoTotal, freight, amountStr, parentVoucherId, nums, containerNumber } = details;
  // Split the INTERCO-PARENT: DR subsidiary receivable (grossTotal),
  //   CR supplier (intercoTotal — goods only), CR freightAccount (freight)
  const intercoAmtStr = intercoTotal.toFixed(2);
  const freightAmtStr = freight.toFixed(2);
  let freightEntryFound = false;

  for (const entry of parentEntries) {
    if (toMoney(entry.debitAmount).greaterThan(0)) {
      await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(amountStr, 0));
      continue;
    }
    if (!toMoney(entry.creditAmount).greaterThan(0)) continue;
    if (entry.ledgerAccountId === freightOpts.freightParentAccountId) {
      freightEntryFound = true;
      await updateVoucherEntryTx(tx, entry.id, {
        ...usdLineAmounts(0, freightAmtStr),
        narration: `Freight - ${nums.join(", ")}${containerNumber ? ` (${containerNumber})` : ""}`,
      });
    } else {
      // Supplier CR → intercoTotal (goods share only)
      await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(0, intercoAmtStr));
    }
  }
  if (!freightEntryFound) {
    // voucher_entries has no company_id column — scope comes from the parent voucher.
    await insertVoucherEntriesTx(tx, {
      voucherId: parentVoucherId,
      ledgerAccountId: freightOpts.freightParentAccountId,
      ...usdLineAmounts(0, freightAmtStr),
      narration: `Freight - ${nums.join(", ")}${containerNumber ? ` (${containerNumber})` : ""}`,
    });
  }
}

async function removeFreightSplitTx(
  tx: DbTransaction,
  parentEntries: (typeof voucherEntries.$inferSelect)[],
  staleFreightEntries: (typeof voucherEntries.$inferSelect)[],
  amountStr: string
) {
  // Reversing parent-paid freight must remove its old freight credit;
  // merely scaling every credit would double-count the payable.
  if (staleFreightEntries.length) {
    await deleteVoucherEntriesTx(
      tx,
      staleFreightEntries.map((entry) => entry.id)
    );
  }
  // No freight split — update the purchase debit and supplier credit.
  const staleIds = new Set(staleFreightEntries.map((entry) => entry.id));
  for (const entry of parentEntries) {
    if (staleIds.has(entry.id)) continue;
    if (toMoney(entry.debitAmount).greaterThan(0)) {
      await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(amountStr, 0));
    } else if (toMoney(entry.creditAmount).greaterThan(0)) {
      await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(0, amountStr));
    }
  }
}
