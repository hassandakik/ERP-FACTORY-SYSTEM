import type { Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
import { computeNetProfitExcelFigures } from "../net-profit-excel/computeNetProfitExcelFigures";
import { readNetProfitStockValues } from "../../services/inventory/stock-valuation/readNetProfitStockValues";
import {
  computeBalancesFromEntries,
  computeStats,
  sectionDetails,
} from "../net-profit-excel-sheets/netProfitExcelSheetsComputeStats";

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** JSON projection of the existing workbook calculations, not an independent ledger calculation. */
export async function readNetProfitStatement(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    if (req.query.companyId !== undefined && req.query.companyId !== String(companyId))
      return res.status(403).json({ message: "Switch the active company to view its report" });
    const { startDate, endDate } = req.query;
    if (
      (startDate !== undefined && !validDate(startDate)) ||
      (endDate !== undefined && !validDate(endDate)) ||
      (typeof startDate === "string" && typeof endDate === "string" && startDate > endDate)
    )
      return res.status(400).json({ message: "Invalid report date range" });
    // This company-wide statement combines sales, stock valuation and account balances.
    // Resolve both financial grants before any workbook or ledger reads.
    if (!(await requireErpFinancialReportAccess(req, res, "sales", true))) return;
    if (!(await requireErpFinancialReportAccess(req, res, "stock", true))) return;
    const figures = await computeNetProfitExcelFigures(req);
    if (figures.companyId !== companyId) return res.status(403).json({ message: "Company scope changed" });
    const { openingStockValue, closingStockValue } = await readNetProfitStockValues(figures);
    const context = {
      companyName: figures.companyName,
      companyAccounts: figures.companyAccounts,
      importChargesIds: figures.importChargesIds,
    };
    const balances = computeBalancesFromEntries(figures.allPeriodEntries);
    const stats = computeStats(
      context,
      balances,
      figures.totalSalesAll.toNumber(),
      openingStockValue,
      closingStockValue,
      false
    );
    const sales = sectionDetails(context, balances, "salesAccount", "credit");
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({
      companyId,
      netProfit: stats.netProfit,
      leftPane: {
        openingStock: { value: stats.openingSt },
        purchaseAccounts: { total: stats.purchaseTotal, accounts: stats.purchaseDetails },
        directExpenses: { total: stats.directExpTotal, accounts: stats.directExpDetails },
        indirectExpenses: { total: stats.indirectExpTotal, accounts: stats.indirectExpDetails },
      },
      rightPane: {
        closingStock: { value: stats.closingSt },
        salesAccounts: { total: stats.salesTotal, accounts: sales.details, ledgerTotal: sales.total },
        directIncomes: { total: stats.directIncTotal, accounts: stats.directIncDetails },
        indirectIncomes: { total: stats.indirectIncTotal, accounts: stats.indirectIncDetails },
      },
    });
  } catch (error: unknown) {
    if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
    return res.status(500).json({ message: getErrorMessage(error) });
  }
}
