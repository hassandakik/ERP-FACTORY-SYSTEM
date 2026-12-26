import { voucherEntries, type vouchers } from "@shared/schema";
import { restateVoucherEntryAmountsTx } from "../accounting/replaceVoucherEntriesTx";
import { eq } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import type { NormalizedEntryAmounts } from "../accounting/currencyAmountsCore";
import { syncStockAdjustmentInventoryTx } from "../accounting/perpetualInventory/stockAdjustments";
import { assertVoucherEditableTx } from "../accounting/voucherCorrection";
import { assertStoredPairedCashOwnershipTx } from "../retail/sackPairedCashPostingGuard";
import { assertStoredVoucherLinesValidTx } from "../accounting/voucher/voucherEntryReplacement";
import { writeAuditEvent } from "../audit";

async function assertEditedVoucherPostingTx(
  tx: DbTransaction,
  voucher: Parameters<typeof assertStoredVoucherLinesValidTx>[1] & { companyId: number }
) {
  await assertStoredVoucherLinesValidTx(tx, voucher);
  await assertStoredPairedCashOwnershipTx(tx, voucher.companyId, voucher.id);
}

type VoucherEntry = typeof voucherEntries.$inferSelect;

function amountEditChanges(previous: VoucherEntry, written: VoucherEntry) {
  return {
    debitAmount: { old: previous.debitAmount, new: written.debitAmount },
    creditAmount: { old: previous.creditAmount, new: written.creditAmount },
    transactionDebitAmount: {
      old: previous.transactionDebitAmount,
      new: written.transactionDebitAmount,
    },
    transactionCreditAmount: {
      old: previous.transactionCreditAmount,
      new: written.transactionCreditAmount,
    },
    transactionCurrency: { old: previous.transactionCurrency, new: written.transactionCurrency },
    historicalExchangeRate: {
      old: previous.historicalExchangeRate,
      new: written.historicalExchangeRate,
    },
    // Wave 12: the whole line before and after.
    entryRows: { old: [previous], new: [written] },
  };
}

/** Rewrites the amounts of one posted line; the voucher must still balance, or nothing is saved. */
export async function editVoucherEntryAmounts({
  voucher,
  previous,
  narration,
  userId,
  username,
  companyId,
  normalized,
  id,
}: {
  voucher: typeof vouchers.$inferSelect;
  previous: VoucherEntry;
  narration: string | undefined;
  userId: string;
  username: string | undefined;
  companyId: number;
  normalized: NormalizedEntryAmounts;
  id: number;
}) {
  return db.transaction(async (tx) => {
    // Phase 22 (B), G4: an amount edit is open-period only (409 otherwise).
    await assertVoucherEditableTx(tx, voucher.id, { companyId });
    await restateVoucherEntryAmountsTx(tx, {
      voucherId: voucher.id,
      entryId: id,
      amounts: {
        transactionCurrency: normalized.transactionCurrency,
        transactionDebitAmount: normalized.transactionDebitAmount,
        transactionCreditAmount: normalized.transactionCreditAmount,
        baseDebitAmount: normalized.baseDebitAmount,
        baseCreditAmount: normalized.baseCreditAmount,
        historicalExchangeRate: normalized.historicalExchangeRate,
        rateConvention: normalized.rateConvention,
        debitAmount: normalized.debitAmount,
        creditAmount: normalized.creditAmount,
        narration: narration ?? previous.narration,
      },
    });
    const [written] = await tx.select().from(voucherEntries).where(eq(voucherEntries.id, id));
    // Perpetual inventory (wave 8.3): a stock adjustment voucher carries its inventory line.
    await syncStockAdjustmentInventoryTx(tx, companyId, voucher.id);
    await assertEditedVoucherPostingTx(tx, voucher);
    // Audit rides the same transaction, so the edit and its record commit together.
    await writeAuditEvent(
      {
        userId,
        username: username || "unknown",
        companyId,
        action: "update",
        tableName: "voucher_entries",
        recordId: id,
        recordIdentifier: voucher.voucherNumber,
        changes: amountEditChanges(previous, written),
      },
      tx
    );
    return written;
  });
}
