import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { companies, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import { GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
import { db } from "../../db";

/** Credits increase what Lubumbashi owes GC; debits reduce it. Opening balances
 * and pre-cutoff postings are not included. Rows with unproven USD values
 * must not silently contribute a guessed amount. */
export async function readGcLshiMovement(companyId: number, ledgerId: number, asOf: string, fromDate = GC_LSHI_MOVEMENT_START) {
  const date = sql<string>`coalesce(${vouchers.effectiveDate}, ${vouchers.voucherDate})`;
  const isUsd = sql`coalesce(${voucherEntries.transactionCurrency}, ${vouchers.currency}) = 'USD'`;
  const credit = sql`coalesce(${voucherEntries.baseCreditAmount}, case when ${isUsd} then coalesce(${voucherEntries.creditAmount}, 0) end)`;
  const debit = sql`coalesce(${voucherEntries.baseDebitAmount}, case when ${isUsd} then coalesce(${voucherEntries.debitAmount}, 0) end)`;
  const amount = sql`${credit} - ${debit}`;
  return db
    .select({
      id: vouchers.id,
      number: vouchers.voucherNumber,
      date,
      description: vouchers.description,
      movementUsd: sql<number | null>`case when count(${amount}) = count(*) then round(sum(${amount}), 2) end`.mapWith(
        Number
      ),
      netPayableUsd: sql<
        number | null
      >`case when sum(count(${amount})) over () = sum(count(*)) over () then round(sum(sum(${amount})) over (), 2) end`.mapWith(
        Number
      ),
      count: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(voucherEntries)
    .innerJoin(vouchers, and(eq(vouchers.id, voucherEntries.voucherId), eq(vouchers.companyId, companyId)))
    .where(
      and(
        eq(voucherEntries.companyId, companyId),
        eq(voucherEntries.ledgerAccountId, ledgerId),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        gte(date, fromDate > GC_LSHI_MOVEMENT_START ? fromDate : GC_LSHI_MOVEMENT_START),
        lte(date, asOf)
      )
    )
    .groupBy(vouchers.id)
    .orderBy(desc(date), desc(vouchers.id))
    .limit(100);
}

/** Use the same canonical account subtype as the GC settlement posting service.
 * Returns up to two candidates so the caller can insist on exactly one. */
export async function readGcLshiLedgerAccounts(companyId: number) {
  return db
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .innerJoin(
      companies,
      and(eq(companies.id, companyId), eq(companies.companyType, "erp"), eq(companies.baseCurrency, "USD"))
    )
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.accountType, "Intercompany"),
        eq(ledgerAccounts.subType, "hadi_sp_intercompany"),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .limit(2);
}
