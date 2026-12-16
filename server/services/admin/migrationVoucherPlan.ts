import { inArray } from "drizzle-orm";
import {
  isGoldenCoastProgrammeVoucher,
  READONLY_MIGRATED_VOUCHER_MESSAGE,
  voucherMutationBlockReason,
} from "../../lib/migratedVoucherGuard";
import { voucherEntries, vouchers } from "@shared/schema";
import {
  buildMigrationVoucherPlan,
  canRetainDeletedDestinationVoucher,
  migrationClearingAmounts,
  type MigrationEntryLike,
} from "../../routes/admin/accountMigrationBalancePlan";
import { AccountMigrationConflict, baseAmount } from "../../routes/admin/registerAccountMigrationPendingRoutes";
import { defined } from "@shared/defined";

import type { DbTransaction } from "../../db";
export async function inspectMigrationVouchersTx(
  tx: DbTransaction,
  touchedVoucherIds: number[],
  srcCompanyId: number,
  destCompanyId: number,
  selectedAccountSet: Set<number>
) {
  const [touchedVoucherRows, touchedEntries] = await Promise.all([
    tx.select().from(vouchers).where(inArray(vouchers.id, touchedVoucherIds)).for("update"),
    tx.select().from(voucherEntries).where(inArray(voucherEntries.voucherId, touchedVoucherIds)),
  ]);
  if (touchedVoucherRows.length !== touchedVoucherIds.length) {
    throw new AccountMigrationConflict("One or more historical vouchers no longer exist. Refresh and retry.");
  }
  const foreignVoucher = touchedVoucherRows.find(
    (voucher) => voucher.companyId !== srcCompanyId && !canRetainDeletedDestinationVoucher(voucher, destCompanyId)
  );
  if (foreignVoucher) {
    throw new AccountMigrationConflict(
      `Voucher ${foreignVoucher.voucherNumber} belongs to another company. This account contains history from an older cross-company migration; move it back to its original company before migrating it again.`
    );
  }
  const protectedVoucher = touchedVoucherRows.find((voucher) => isGoldenCoastProgrammeVoucher(voucher));
  if (protectedVoucher) {
    throw new AccountMigrationConflict(
      `Voucher ${protectedVoucher.voucherNumber} is controlled by the Golden Coast accounting programme and cannot be moved by account migration.`
    );
  }

  const entriesByVoucher = new Map<number, MigrationEntryLike[]>();
  for (const entry of touchedEntries) {
    const rows = entriesByVoucher.get(entry.voucherId) ?? [];
    rows.push(entry);
    entriesByVoucher.set(entry.voucherId, rows);
  }
  const voucherById = new Map(touchedVoucherRows.map((voucher) => [voucher.id, voucher]));
  // The account now belongs to the destination. Its already-deleted
  // destination history is correctly scoped without changing any
  // voucher or line. A later Move Back treats that pre-existing
  // destination history as current history and safely returns it.
  const sourceVoucherIds = touchedVoucherIds.filter(
    (voucherId) => defined(voucherById.get(voucherId), "touched voucher").companyId === srcCompanyId
  );
  const voucherPlans = sourceVoucherIds.map((voucherId) => {
    const plan = buildMigrationVoucherPlan(voucherId, entriesByVoucher.get(voucherId) ?? [], selectedAccountSet);
    const sourceVoucher = defined(voucherById.get(voucherId), "touched voucher");
    const mutationReason = voucherMutationBlockReason(sourceVoucher);
    return {
      plan,
      sourceVoucher,
      moveIntact: plan.isExclusive && mutationReason !== READONLY_MIGRATED_VOUCHER_MESSAGE,
    };
  });
  return voucherPlans;
}
export function clearingEntry(
  plan: ReturnType<typeof buildMigrationVoucherPlan>,
  voucherId: number,
  ledgerAccountId: number,
  sourceNumber: string
) {
  const clearing = migrationClearingAmounts(plan);
  if (!clearing) return null;
  return {
    voucherId,
    ledgerAccountId,
    debitAmount: clearing.debitAmount,
    creditAmount: clearing.creditAmount,
    narration: `Account migration clearing for ${sourceNumber}`,
    transactionCurrency: "USD",
    transactionDebitAmount: baseAmount(clearing.debitAmount),
    transactionCreditAmount: baseAmount(clearing.creditAmount),
    baseDebitAmount: baseAmount(clearing.debitAmount),
    baseCreditAmount: baseAmount(clearing.creditAmount),
    historicalExchangeRate: "1.0000000000",
    rateConvention: "IDENTITY",
  } as const;
}
export function destinationEntries(
  plan: ReturnType<typeof buildMigrationVoucherPlan>,
  voucherId: number,
  sourceNumber: string
) {
  return plan.selectedEntries.map((entry) => ({
    voucherId,
    ledgerAccountId: entry.ledgerAccountId,
    debitAmount: entry.debitAmount ?? "0",
    creditAmount: entry.creditAmount ?? "0",
    narration: entry.narration ? `Moved from ${sourceNumber} - ${entry.narration}` : `Moved from ${sourceNumber}`,
    transactionCurrency: entry.transactionCurrency,
    transactionDebitAmount: entry.transactionDebitAmount,
    transactionCreditAmount: entry.transactionCreditAmount,
    baseDebitAmount: entry.baseDebitAmount ?? baseAmount(entry.debitAmount),
    baseCreditAmount: entry.baseCreditAmount ?? baseAmount(entry.creditAmount),
    historicalExchangeRate: entry.historicalExchangeRate,
    rateConvention: entry.rateConvention,
  }));
}
