import type { Express } from "express";

import { and, asc, eq, gte, inArray, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { debitMinusCredit, signedOpeningBalance, sumMoney, toMoney } from "../../lib/money";
import { ledgerAccounts, locations, suppliers, voucherEntries, vouchers } from "@shared/schema";
import { monthlyStatementAccountIds } from "./reportsLedgerRoutesMonthlyStatementAccountIds";
import { ledgerVoucherDateRange } from "./ledgerVoucherDateRange";
import { registerLedgerMonthlySummaryRoutes } from "./registerLedgerMonthlySummaryRoutes";
import { registerOfflineLedgerPosReportRoutes } from "./offlineLedgerPosReportRoutes";

export function registerReportsLedgerRoutes(app: Express) {
  registerOfflineLedgerPosReportRoutes(app);
  registerLedgerMonthlySummaryRoutes(app);

  app.get("/api/reports/ledger-vouchers/:accountId/:year/:month", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const accountId = Number(req.params.accountId);
      const year = Number(req.params.year);
      const month = Number(req.params.month);
      if (!Number.isSafeInteger(accountId) || accountId <= 0 || !Number.isInteger(year) || !Number.isInteger(month)) {
        return res.status(400).json({ message: "Invalid parameters" });
      }

      const range = ledgerVoucherDateRange(year, month, req.query.startDate, req.query.endDate);
      if (!range) return res.status(400).json({ message: "Invalid ledger date range" });

      const account = await db
        .select()
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)))
        .execute()
        .then((rows) => rows[0]);
      if (!account) return res.status(404).json({ message: "Account not found" });
      const statementAccountIds = await monthlyStatementAccountIds(companyId, accountId);

      const monthNames = [
        "",
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
      ];

      // One aggregate row: the movement before the period, summed exactly in SQL
      // (numeric NaN counted as zero, as toMoney reads it).
      const openingEntries = await db
        .select({
          debit: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.debitAmount}, 'NaN')), 0)::text`,
          credit: sql<string>`COALESCE(SUM(NULLIF(${voucherEntries.creditAmount}, 'NaN')), 0)::text`,
        })
        .from(voucherEntries)
        .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
        .where(
          and(
            inArray(voucherEntries.ledgerAccountId, statementAccountIds),
            eq(vouchers.companyId, companyId),
            isNull(vouchers.deletedAt),
            eq(vouchers.optional, false),
            lt(vouchers.voucherDate, range.startDate)
          )
        )
        .execute();

      const openingBalSide = (account.openingBalanceSide as string) || "Dr";
      // Credit-positive, as this report has always signed it.
      const openingBalance = toMoney(0)
        .minus(signedOpeningBalance(account.openingBalance, openingBalSide))
        .minus(debitMinusCredit(openingEntries.map((e) => ({ debitAmount: e.debit, creditAmount: e.credit }))));

      const voucherEntriesData = await db
        .select({
          entryId: voucherEntries.id,
          voucherId: vouchers.id,
          voucherNumber: vouchers.voucherNumber,
          voucherType: vouchers.voucherType,
          voucherDescription: vouchers.description,
          createdAt: vouchers.createdAt,
          companyId: vouchers.companyId,
          date: vouchers.voucherDate,
          debit: voucherEntries.debitAmount,
          credit: voucherEntries.creditAmount,
          supplierId: voucherEntries.supplierId,
          locationId: vouchers.locationId,
          narration: voucherEntries.narration,
        })
        .from(voucherEntries)
        .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
        .where(
          and(
            inArray(voucherEntries.ledgerAccountId, statementAccountIds),
            eq(vouchers.companyId, companyId),
            isNull(vouchers.deletedAt),
            eq(vouchers.optional, false),
            gte(vouchers.voucherDate, range.startDate),
            lte(vouchers.voucherDate, range.endDate)
          )
        )
        .orderBy(vouchers.voucherDate, vouchers.voucherNumber, voucherEntries.id)
        .execute();

      // Carry the exact posted running balance before any presentation filtering.
      let runningBalance = openingBalance;
      const balances = voucherEntriesData.map((entry) => {
        runningBalance = runningBalance.plus(toMoney(entry.credit)).minus(toMoney(entry.debit));
        return runningBalance.toNumber();
      });
      const particularsFor = await loadLedgerLineParticulars(voucherEntriesData, accountId);
      const vouchersWithDetails = voucherEntriesData.map((entry, index) => ({
        id: entry.entryId,
        voucherId: entry.voucherId,
        date: entry.date,
        particulars: particularsFor(entry),
        voucherType: entry.voucherType,
        voucherNumber: entry.voucherNumber,
        voucherDescription: entry.voucherDescription,
        createdAt: entry.createdAt,
        companyId: entry.companyId,
        runningBalance: balances[index],
        debit: toMoney(entry.debit).toNumber(),
        credit: toMoney(entry.credit).toNumber(),
      }));

      const totalDebit = sumMoney(voucherEntriesData.map((entry) => entry.debit));
      const totalCredit = sumMoney(voucherEntriesData.map((entry) => entry.credit));
      const totals = { debit: totalDebit.toNumber(), credit: totalCredit.toNumber() };
      res.json({
        companyId,
        ...range,
        account: { id: account.id, code: account.code, name: account.name },
        month,
        monthName: monthNames[month],
        year,
        openingBalance: openingBalance.toNumber(),
        vouchers: vouchersWithDetails,
        totals,
        closingBalance: openingBalance.plus(totalCredit).minus(totalDebit).toNumber(),
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

interface LedgerLineSource {
  voucherId: number;
  supplierId: number | null;
  locationId: number | null;
  narration: string | null;
}

/**
 * The "particulars" text of each statement line: the supplier, else the
 * voucher's location, else the narration, else the first other account on the
 * voucher. Looks every supplier, location and contra voucher up in one query
 * each instead of one query per line.
 */
async function loadLedgerLineParticulars(lines: LedgerLineSource[], accountId: number) {
  const supplierIds = new Set<number>();
  const locationIds = new Set<number>();
  const contraVoucherIds = new Set<number>();
  const updateSupplierIds = () => {
    for (const line of lines) {
      if (line.supplierId) supplierIds.add(line.supplierId);
      else if (line.locationId) locationIds.add(line.locationId);
      else if (!line.narration) contraVoucherIds.add(line.voucherId);
    }
  };
  updateSupplierIds();
  const supplierNames = new Map<number, string | null>();
  const locationNames = new Map<number, string>();
  const contraNames = new Map<number, string>();
  if (supplierIds.size) {
    const rows = await db
      .select({ id: suppliers.id, legalName: suppliers.legalName })
      .from(suppliers)
      .where(inArray(suppliers.id, [...supplierIds]))
      .execute();
    for (const row of rows) supplierNames.set(row.id, row.legalName);
  }
  if (locationIds.size) {
    const rows = await db
      .select({ id: locations.id, name: locations.name })
      .from(locations)
      .where(inArray(locations.id, [...locationIds]))
      .execute();
    for (const row of rows) locationNames.set(row.id, row.name);
  }
  if (contraVoucherIds.size) {
    const rows = await db
      .select({ voucherId: voucherEntries.voucherId, accountName: ledgerAccounts.name })
      .from(voucherEntries)
      .innerJoin(ledgerAccounts, eq(voucherEntries.ledgerAccountId, ledgerAccounts.id))
      .where(
        and(inArray(voucherEntries.voucherId, [...contraVoucherIds]), ne(voucherEntries.ledgerAccountId, accountId))
      )
      .orderBy(asc(voucherEntries.voucherId), asc(voucherEntries.id))
      .execute();
    for (const row of rows) if (!contraNames.has(row.voucherId)) contraNames.set(row.voucherId, row.accountName);
  }
  return (line: LedgerLineSource): string => {
    if (line.supplierId) return supplierNames.get(line.supplierId) || "Unknown Supplier";
    if (line.locationId) return locationNames.get(line.locationId) || "Unknown Location";
    if (line.narration) return line.narration.substring(0, 50);
    return contraNames.get(line.voucherId) || "Multiple Accounts";
  };
}
