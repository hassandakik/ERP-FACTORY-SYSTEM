// Extracted from ./netProfitExcelRoute.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { storage } from "../../storage";
import { vouchers, voucherEntries, salesItems } from "@shared/schema";
import { eq, and, inArray, sql, isNull, gte, lte } from "drizzle-orm";
import { netProfitSection, type NetProfitBalanceEntry } from "../net-profit-excel-sheets/netProfitExcelSheets";
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { ledgerCarriesStock } from "../../services/accounting/perpetualInventory/reportBasis";
import { voucherBookedOnSql } from "../../services/accounting/balances/partyLineRules";
import { notFiscalClosingVoucherSql } from "../../services/accounting/balances/periodReportRules";
import type { Request } from "express";
import { HttpError } from "../../lib/httpError";

export type FixedNetProfitScope = {
  companyId: number;
  startDate: Date | null;
  endDate: Date | null;
  periodLabel: string;
};

/** Reuse the workbook loader with a company and period already verified by a caller. */
export async function computeNetProfitExcelFigures(req: Request, fixedScope?: FixedNetProfitScope) {
  const companyId = resolveNetProfitExcelCompany(req, fixedScope);

  const allCompanies = await storage.getAllCompanies();
  const company = allCompanies.find((c) => c.id === companyId);
  const companyName = company?.name || "Company";

  const { startDate, endDate, periodLabel } = resolveNetProfitExcelPeriod(req, fixedScope);
  // Perpetual inventory (wave 8.5): when the ledger carries the stock as of the
  // period end, cost of sales is in the ledger (COGS) and the periodic opening
  // and closing stock terms, and the computed stock in net position, drop out.
  const ledgerStock = await ledgerCarriesStock(companyId, endDate ? endDate.toISOString().split("T")[0] : null);

  const companyAccounts = await storage.getAllLedgerAccounts(companyId, true);

  // Fetch period vouchers WITH their dates for monthly grouping. The fiscal
  // closing journal is not period profit (wave 17 A).
  const voucherConditions = [
    eq(vouchers.companyId, companyId),
    isNull(vouchers.deletedAt),
    eq(vouchers.optional, false),
    notFiscalClosingVoucherSql,
  ];
  // One date basis with the engine (wave 13, R2): a voucher counts from
  // COALESCE(effective_date, voucher_date), for the period and its months.
  if (startDate) voucherConditions.push(gte(voucherBookedOnSql, startDate.toISOString().split("T")[0]));
  if (endDate) voucherConditions.push(lte(voucherBookedOnSql, endDate.toISOString().split("T")[0]));

  const allPeriodVouchers = await db
    .select({ id: vouchers.id, voucherDate: sql`${voucherBookedOnSql}::text`.mapWith(String) })
    .from(vouchers)
    .where(and(...voucherConditions))
    .execute();

  // Group voucher IDs by YYYY-MM
  const vouchersByMonth = new Map<string, number[]>();
  for (const v of allPeriodVouchers) {
    const mk = String(v.voucherDate).slice(0, 7);
    if (!vouchersByMonth.has(mk)) vouchersByMonth.set(mk, []);
    vouchersByMonth.get(mk)?.push(v.id);
  }
  const sortedMonths = Array.from(vouchersByMonth.keys()).sort();

  // Fetch ALL entries for ALL period vouchers at once.
  // COALESCE(base_debit_amount, debit_amount): uses historical USD base when available.
  const allPeriodVoucherIds = allPeriodVouchers.map((v) => v.id);
  const allPeriodEntries =
    allPeriodVoucherIds.length > 0
      ? await db
          .select({
            ledgerAccountId: voucherEntries.ledgerAccountId,
            voucherId: voucherEntries.voucherId,
            debitAmount: sql<string>`COALESCE("voucher_entries"."base_debit_amount", "voucher_entries"."debit_amount")`,
            creditAmount: sql<string>`COALESCE("voucher_entries"."base_credit_amount", "voucher_entries"."credit_amount")`,
          })
          .from(voucherEntries)
          .where(inArray(voucherEntries.voucherId, allPeriodVoucherIds))
          .execute()
      : [];

  // Only a linked source journal has a matching off-ledger inventory issue.
  // Unrelated manual credits to the same expense account must retain their effect.
  const transferVouchers = new Set<number>();
  if (sortedMonths.length > 1 && companyAccounts.some(acc => acc.code === "SOLD_STOCK")) {
    const linked = await db.execute<{ voucher_id: number }>(sql`
      SELECT l.voucher_id FROM sales_transfer_links l
      JOIN sales_transfer_orders o ON o.id=l.order_id
      JOIN sales_transfer_revisions r ON r.order_id=l.order_id AND r.version=l.version
      WHERE o.source_company_id=${companyId} AND r.inventory_basis='periodic' AND l.stage='source' AND l.voucher_id IS NOT NULL
    `);
    for (const row of linked.rows) transferVouchers.add(row.voucher_id);
  }

  // Map entries by voucherId for fast monthly lookup
  const entriesByVoucherId = new Map<number, NetProfitBalanceEntry[]>();
  for (const e of allPeriodEntries) {
    if (!entriesByVoucherId.has(e.voucherId)) entriesByVoucherId.set(e.voucherId, []);
    entriesByVoucherId.get(e.voucherId)?.push(transferVouchers.has(e.voucherId) ? { ...e, salesTransfer: true } : e);
  }

  // Fetch ALL sales with dates for the period
  const salesConditions = [eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)];
  if (startDate) salesConditions.push(gte(voucherBookedOnSql, startDate.toISOString().split("T")[0]));
  if (endDate) salesConditions.push(lte(voucherBookedOnSql, endDate.toISOString().split("T")[0]));
  const allSalesRows = await db
    .select({ voucherDate: sql`${voucherBookedOnSql}::text`.mapWith(String), total: salesItems.totalSales })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(...salesConditions))
    .execute();

  // Group POS sales by month
  const ZERO = new MoneyDecimal(0);
  const salesByMonth = new Map<string, Decimal>();
  let totalSalesAll = ZERO;
  for (const s of allSalesRows) {
    const mk = String(s.voucherDate).slice(0, 7);
    const v = toMoney(s.total);
    salesByMonth.set(mk, (salesByMonth.get(mk) ?? ZERO).plus(v));
    totalSalesAll = totalSalesAll.plus(v);
  }

  // ERP voucher-based income: the income accounts read through the sales
  // total (SALES-named and uncategorised income, netProfitSection
  // "salesAccount") that appear in non-POS vouchers. Direct and indirect
  // income have their own sections.
  const importChargesParent = companyAccounts.find((acc) => acc.code === "IMPORT_CHARGES");
  const importChargesIds = new Set<number>();
  if (importChargesParent) {
    importChargesIds.add(importChargesParent.id);
    companyAccounts.forEach((acc) => {
      if (acc.parentId === importChargesParent.id) importChargesIds.add(acc.id);
    });
  }
  const xlsxMissedIncomeAccounts = companyAccounts.filter(
    (acc) => netProfitSection(acc, importChargesIds) === "salesAccount"
  );
  // Re-fetch pos voucher IDs for the period to exclude from ERP income calculation
  const posPeriodVouchersXlsx =
    allPeriodVoucherIds.length > 0 && xlsxMissedIncomeAccounts.length > 0
      ? await db
          .select({ voucherId: salesItems.voucherId })
          .from(salesItems)
          .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
          .where(and(...salesConditions))
          .execute()
      : [];
  const posVIdSetXlsx = new Set(posPeriodVouchersXlsx.map((r) => r.voucherId));
  const nonPosVIdsXlsx = allPeriodVoucherIds.filter((id) => !posVIdSetXlsx.has(id));

  // Map voucherId → voucherDate for nonPosVouchers
  const voucherDateMap = new Map<number, string>();
  for (const v of allPeriodVouchers) voucherDateMap.set(v.id, v.voucherDate as string);

  if (xlsxMissedIncomeAccounts.length > 0 && nonPosVIdsXlsx.length > 0) {
    const missedAccIdsXlsx = xlsxMissedIncomeAccounts.map((a) => a.id);
    const erpIncEntries = await db
      .select({
        ledgerAccountId: voucherEntries.ledgerAccountId,
        voucherId: voucherEntries.voucherId,
        debitAmount: sql<string>`COALESCE("voucher_entries"."base_debit_amount", "voucher_entries"."debit_amount")`,
        creditAmount: sql<string>`COALESCE("voucher_entries"."base_credit_amount", "voucher_entries"."credit_amount")`,
      })
      .from(voucherEntries)
      .where(
        and(
          inArray(voucherEntries.voucherId, nonPosVIdsXlsx),
          inArray(voucherEntries.ledgerAccountId, missedAccIdsXlsx)
        )
      )
      .execute();
    for (const e of erpIncEntries) {
      const net = toMoney(e.creditAmount).minus(toMoney(e.debitAmount));
      if (net.abs().lessThan(0.001)) continue;
      const vDate = voucherDateMap.get(e.voucherId);
      if (!vDate) continue;
      const mk = vDate.slice(0, 7);
      salesByMonth.set(mk, (salesByMonth.get(mk) ?? ZERO).plus(net));
      totalSalesAll = totalSalesAll.plus(net);
    }
  }
  return {
    companyId,
    companyName,
    startDate,
    endDate,
    periodLabel,
    ledgerStock,
    companyAccounts,
    vouchersByMonth,
    sortedMonths,
    allPeriodEntries,
    entriesByVoucherId,
    ZERO,
    salesByMonth,
    totalSalesAll,
    importChargesIds,
  };
}

function resolveNetProfitExcelCompany(req: Request, fixedScope?: FixedNetProfitScope) {
  const role = req.user?.role;
  const isAdminOrDev = hasRolePermission(role, "system.admin");
  const requestedCompanyId = req.query.companyId ? parseInt(req.query.companyId as string) : null;
  const companyId =
    fixedScope?.companyId ?? (isAdminOrDev && requestedCompanyId ? requestedCompanyId : req.session.currentCompanyId);
  if (!companyId) throw new HttpError(400, "No company selected");
  return companyId;
}

function resolveNetProfitExcelPeriod(req: Request, fixedScope?: FixedNetProfitScope) {
  const startDate = fixedScope
    ? fixedScope.startDate
    : req.query.startDate
      ? new Date(req.query.startDate as string)
      : null;
  const endDate = fixedScope ? fixedScope.endDate : req.query.endDate ? new Date(req.query.endDate as string) : null;
  const periodLabel = fixedScope ? fixedScope.periodLabel : (req.query.periodLabel as string) || "All Time";
  return { startDate, endDate, periodLabel };
}
