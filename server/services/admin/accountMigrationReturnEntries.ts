import type { DbTransaction } from "../../db";
import { type MigrationVoucherPlan, migrationClearingAmounts } from "../../routes/admin/accountMigrationBalancePlan";
import { baseAmount } from "../../routes/admin/getOrCreateMigrationClearingAccount";
import { insertVoucherEntriesTx } from "../accounting/voucher-entry-writes/voucherEntryWrites";

/** Copies the selected lines to the return voucher, with a clearing line for their net. */
export async function insertReturnedEntriesTx(
  tx: DbTransaction,
  {
    plan,
    destinationVoucher,
    sourceVoucher,
    originalClearingAccountId,
  }: {
    plan: MigrationVoucherPlan;
    destinationVoucher: { id: number };
    sourceVoucher: { voucherNumber: string };
    originalClearingAccountId: number;
  }
) {
  if (plan.selectedEntries.length > 0) {
    await insertVoucherEntriesTx(
      tx,
      plan.selectedEntries.map((entry) => ({
        voucherId: destinationVoucher.id,
        ledgerAccountId: entry.ledgerAccountId,
        debitAmount: entry.debitAmount ?? "0",
        creditAmount: entry.creditAmount ?? "0",
        narration: entry.narration
          ? `Returned from ${sourceVoucher.voucherNumber} - ${entry.narration}`
          : `Returned from ${sourceVoucher.voucherNumber}`,
        transactionCurrency: entry.transactionCurrency,
        transactionDebitAmount: entry.transactionDebitAmount,
        transactionCreditAmount: entry.transactionCreditAmount,
        baseDebitAmount: entry.baseDebitAmount ?? baseAmount(entry.debitAmount),
        baseCreditAmount: entry.baseCreditAmount ?? baseAmount(entry.creditAmount),
        historicalExchangeRate: entry.historicalExchangeRate,
        rateConvention: entry.rateConvention,
      }))
    );
  }

  const clearing = migrationClearingAmounts(plan);
  if (clearing) {
    await insertVoucherEntriesTx(tx, {
      voucherId: destinationVoucher.id,
      ledgerAccountId: originalClearingAccountId,
      debitAmount: clearing.debitAmount,
      creditAmount: clearing.creditAmount,
      narration: `Account migration return clearing for ${sourceVoucher.voucherNumber}`,
      transactionCurrency: "USD",
      transactionDebitAmount: baseAmount(clearing.debitAmount),
      transactionCreditAmount: baseAmount(clearing.creditAmount),
      baseDebitAmount: baseAmount(clearing.debitAmount),
      baseCreditAmount: baseAmount(clearing.creditAmount),
      historicalExchangeRate: "1.0000000000",
      rateConvention: "IDENTITY",
    });
  }
}
