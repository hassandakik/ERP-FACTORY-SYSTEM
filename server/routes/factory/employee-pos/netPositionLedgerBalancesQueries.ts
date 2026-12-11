// Extracted from ./netPositionLedgerBalances.ts
import {
  netPositionRecordedThrough,
  netPositionKnownTransactionThrough,
  netPositionVoucherEntryKnown,
} from "../../../services/factory/netPositionAsOf";
import { db, type DatabaseOrTransaction } from "../../../db";
import { sql, eq, and, isNotNull, isNull } from "drizzle-orm";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import { customers, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";

/** The factory company's ledger accounts that existed (and were not deleted) as of the report. */
export async function loadFactoryLedgerAccounts(companyId: number, asOfContext: FactoryNetPositionAsOf) {
  return db
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        asOfContext.isHistorical
          ? sql`(${ledgerAccounts.deletedAt} IS NULL OR NOT ${netPositionRecordedThrough(sql`${ledgerAccounts.deletedAt}`, asOfContext, "utc-naive-timestamp")})`
          : isNull(ledgerAccounts.deletedAt),
        asOfContext.isHistorical
          ? netPositionRecordedThrough(sql`${ledgerAccounts.createdAt}`, asOfContext, "utc-naive-timestamp")
          : sql`TRUE`
      )
    );
}

/** Reduce eligible movements in PostgreSQL, including the per-line evidence used by FX wallets. */
export async function loadFactoryLedgerTotals(
  companyId: number,
  scope: FactoryNetPositionAsOf,
  heldVouchers: ReadonlySet<number>,
  employeeLedgerIds: readonly number[],
  executor: DatabaseOrTransaction = db
) {
  const bookedOn = sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate})`;
  // Match toMoney on nullable legacy numeric fields, including PostgreSQL numeric NaN.
  const amount = (value: ReturnType<typeof sql>) => sql`COALESCE(NULLIF(${value}, 'NaN'::numeric), 0)`;
  const debit = amount(sql`${voucherEntries.debitAmount}`);
  const credit = amount(sql`${voucherEntries.creditAmount}`);
  const baseDebit = amount(sql`COALESCE(${voucherEntries.baseDebitAmount}, ${voucherEntries.debitAmount})`);
  const baseCredit = amount(sql`COALESCE(${voucherEntries.baseCreditAmount}, ${voucherEntries.creditAmount})`);
  return executor
    .select({
      ledgerAccountId: voucherEntries.ledgerAccountId,
      debit: sql<string>`SUM(${debit})::text`,
      credit: sql<string>`SUM(${credit})::text`,
      preciseNet: sql<string>`SUM(${baseDebit} - ${baseCredit})::text`,
      roundingOnly: sql<boolean>`BOOL_AND(ROUND(${baseDebit}, 2) = ${debit} AND ROUND(${baseCredit}, 2) = ${credit})`,
    })
    .from(vouchers)
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, false),
        isNotNull(voucherEntries.ledgerAccountId),
        scope.isHistorical
          ? sql`(${vouchers.deletedAt} IS NULL OR NOT ${netPositionRecordedThrough(sql`${vouchers.deletedAt}`, scope, "utc-naive-timestamp")})`
          : isNull(vouchers.deletedAt),
        scope.isHistorical
          ? netPositionKnownTransactionThrough(bookedOn, sql`${vouchers.createdAt}`, scope, "utc-naive-timestamp")
          : sql`${bookedOn} <= ${scope.asOf}`,
        scope.isHistorical
          ? netPositionVoucherEntryKnown(sql`${voucherEntries.createdAt}`, sql`${voucherEntries.voucherId}`, scope)
          : undefined,
        heldVouchers.size ? sql`${vouchers.id} <> ALL(${sql.param([...heldVouchers])}::integer[])` : undefined,
        employeeLedgerIds.length
          ? sql`(${voucherEntries.employeeId} IS NOT NULL OR ${voucherEntries.ledgerAccountId} <> ALL(${sql.param(employeeLedgerIds)}::integer[]))`
          : undefined
      )
    )
    .groupBy(voucherEntries.ledgerAccountId);
}

/** Every factory customer that existed (and was not deleted) as of the report. */
export async function loadNetPositionCustomers(companyId: number, asOfContext: FactoryNetPositionAsOf) {
  return db
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.companyId, companyId),
        asOfContext.isHistorical
          ? sql`(${customers.deletedAt} IS NULL OR NOT ${netPositionRecordedThrough(sql`${customers.deletedAt}`, asOfContext, "utc-naive-timestamp")})`
          : isNull(customers.deletedAt),
        asOfContext.isHistorical
          ? netPositionRecordedThrough(sql`${customers.createdAt}`, asOfContext, "utc-naive-timestamp")
          : sql`TRUE`
      )
    );
}
