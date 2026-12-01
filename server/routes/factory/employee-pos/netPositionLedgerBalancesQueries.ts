// Extracted from ./netPositionLedgerBalances.ts
import {
  netPositionRecordedThrough,
  netPositionKnownTransactionThrough,
  netPositionVoucherEntryKnown,
} from "../../../services/factory/netPositionAsOf";
import { db } from "../../../db";
import { sql, eq, and, inArray, isNull } from "drizzle-orm";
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

/** Lines of the factory company's non-optional vouchers known as of the report. */
export async function loadFactoryVoucherEntries(companyId: number, asOfContext: FactoryNetPositionAsOf, asOf: string) {
  const factoryVouchers = await db
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.optional, false),
        asOfContext.isHistorical
          ? sql`(${vouchers.deletedAt} IS NULL OR NOT ${netPositionRecordedThrough(sql`${vouchers.deletedAt}`, asOfContext, "utc-naive-timestamp")})`
          : isNull(vouchers.deletedAt),
        asOfContext.isHistorical
          ? netPositionKnownTransactionThrough(
              sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate})`,
              sql`${vouchers.createdAt}`,
              asOfContext,
              "utc-naive-timestamp"
            )
          : sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) <= ${asOf}`
      )
    );

  const fVoucherIds = factoryVouchers.map((v) => v.id);
  const factoryEntries =
    fVoucherIds.length > 0
      ? await db
          .select()
          .from(voucherEntries)
          .where(
            and(
              inArray(voucherEntries.voucherId, fVoucherIds),
              asOfContext.isHistorical
                ? netPositionVoucherEntryKnown(
                    sql`${voucherEntries.createdAt}`,
                    sql`${voucherEntries.voucherId}`,
                    asOfContext
                  )
                : sql`TRUE`
            )
          )
      : [];
  return factoryEntries;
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
