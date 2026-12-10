import type { Request, Response } from "express";
import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { companies, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import { GC_LSHI_MOVEMENT_COMPANY_ID, GC_LSHI_MOVEMENT_START, type GcLshiMovement } from "@shared/gcLshiMovement";
import { db } from "../../db";
import { getCompanyBusinessDate } from "../../lib/dateUtils";

/** Credits increase what Lubumbashi owes GC; debits reduce it. Opening balances
 * and pre-cutoff postings are not included. Rows with unproven USD values
 * must not silently contribute a guessed amount. */
export async function readGcLshiMovement(companyId: number, ledgerId: number, asOf: string) {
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
        gte(date, GC_LSHI_MOVEMENT_START),
        lte(date, asOf)
      )
    )
    .groupBy(vouchers.id)
    .orderBy(desc(date), desc(vouchers.id))
    .limit(100);
}

export async function sendGcLshiMovement(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  const companyId = req.session.currentCompanyId;
  if (companyId !== GC_LSHI_MOVEMENT_COMPANY_ID || req.query.expectedCompany !== String(companyId)) {
    return res.status(403).json({ message: "GC movement is not available for this company" });
  }
  const today = getCompanyBusinessDate("Africa/Lubumbashi");
  const requested = req.query.asOf;
  const parsed =
    typeof requested === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? new Date(requested + "T00:00:00Z") : null;
  if (
    requested !== undefined &&
    (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== requested)
  ) {
    return res.status(400).json({ message: "Invalid as-of date" });
  }
  const asOf = typeof requested === "string" && requested < today ? requested : today;
  if (asOf < GC_LSHI_MOVEMENT_START) return res.json(null);

  // Use the same canonical account subtype as the GC settlement posting service.
  const accounts = await db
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
  if (accounts.length !== 1) return res.status(503).json({ message: "GC–LSHI ledger could not be uniquely verified" });

  const rows = await readGcLshiMovement(companyId, accounts[0].id, asOf);
  const response: GcLshiMovement = {
    companyId,
    startDate: GC_LSHI_MOVEMENT_START,
    asOf,
    netPayableUsd: rows.length ? rows[0].netPayableUsd : 0,
    count: rows[0]?.count ?? 0,
    vouchers: rows.map(({ count: _count, netPayableUsd: _net, ...row }) => row),
  };
  return res.json(response);
}
