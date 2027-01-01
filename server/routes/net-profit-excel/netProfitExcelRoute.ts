import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import { allSheets } from "@shared/universal-excel/sheetLayouts";
import { loadCompanyExcelAppearance } from "../../services/excelAppearanceSettings";
import { writeWorkbookBuffer } from "../../lib/exportWorker/workbookWorker";
import { sendWorkbookBytes } from "../../excelHelper";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth } from "../../auth";
import { logAudit } from "../helpers/_helpers";
import { calculateNetPositionAsOf } from "../../helpers/calculateNetPositionAsOf";
import {
  computeBalancesFromEntries,
  computeStats,
  fmtMonthLabel,
  writeSheet,
  writeSummarySheet,
  type NetProfitSheetContext,
} from "../net-profit-excel-sheets/netProfitExcelSheets";
import { computeNetProfitExcelFigures } from "./computeNetProfitExcelFigures";
import { readNetProfitStockValues } from "../../services/inventory/stock-valuation/readNetProfitStockValues";
import { getSessionUserId } from "../../lib/requestContext";

export function registerNetProfitExcelRoute(app: Express) {
  app.get("/api/reports/net-profit-excel", requireAuth, async (req, res) => {
    try {
      const netProfitExcelFiguresResult = await computeNetProfitExcelFigures(req);
      const {
        companyId,
        companyName,
        endDate,
        periodLabel,
        companyAccounts,
        vouchersByMonth,
        sortedMonths,
        allPeriodEntries,
        entriesByVoucherId,
        ZERO,
        salesByMonth,
        totalSalesAll,
        importChargesIds,
      } = netProfitExcelFiguresResult;

      const { openingStockValue, closingStockValue } = await readNetProfitStockValues(netProfitExcelFiguresResult);
      const isoDate = (date: Date) => date.toISOString().split("T")[0];
      const today = await companyBusinessDate(companyId);

      // Net position (wave 13, R5/X4): the one dated net position,
      // calculateNetPositionAsOf as of the period end (today for all time),
      // which takes ledger accounts, banks, customers, suppliers and employees
      // from the balance engine and lists unposted amounts apart. The workbook
      // used to compute its own: it divided USD-base Cash balances by the CFA
      // rate, took the payroll from employees.current_balance and read no bank
      // accounts or customers. The sheets do not print it (their layout is
      // unchanged); it is recorded in the workbook's description.
      const netPositionAsOf = endDate && isoDate(endDate) < today ? isoDate(endDate) : today;
      const netPosition = await calculateNetPositionAsOf(companyId, netPositionAsOf);
      const netPositionValue = netPosition.netPosition;

      // Bundled once and passed to every stats/sheet call; these three were
      // captured from this scope before the sheet code moved out.
      const sheetCtx: NetProfitSheetContext = {
        companyAccounts,
        importChargesIds,
        companyName,
      };

      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.default.Workbook();
      workbook.creator = "ERP System";
      workbook.created = new Date();
      workbook.description = `Net position as of ${netPositionAsOf}: ${netPositionValue.toFixed(2)}`;

      if (sortedMonths.length > 1) {
        // Summary sheet first (one column per month + grand total)
        const allBalances = computeBalancesFromEntries(allPeriodEntries);
        const totalStats = computeStats(
          sheetCtx,
          allBalances,
          totalSalesAll.toNumber(),
          openingStockValue,
          closingStockValue,
          false
        );
        const monthStatsList = sortedMonths.map((mk) => {
          const monthVIds = vouchersByMonth.get(mk) ?? [];
          const monthEntries = monthVIds.flatMap((id) => entriesByVoucherId.get(id) || []);
          const monthBalances = computeBalancesFromEntries(monthEntries);
          const monthSales = (salesByMonth.get(mk) ?? ZERO).toNumber();
          return computeStats(sheetCtx, monthBalances, monthSales, 0, 0, true);
        });
        const monthLabels = sortedMonths.map(fmtMonthLabel);

        const summaryWs = workbook.addWorksheet("Summary");
        writeSummarySheet(sheetCtx, summaryWs, monthStatsList, totalStats, monthLabels, netPositionValue);

        // One detail sheet per month
        for (let i = 0; i < sortedMonths.length; i++) {
          const mk = sortedMonths[i];
          const ws = workbook.addWorksheet(fmtMonthLabel(mk));
          writeSheet(sheetCtx, ws, monthStatsList[i], fmtMonthLabel(mk), false, 0);
        }
      } else {
        // Single sheet
        const allBalances = computeBalancesFromEntries(allPeriodEntries);
        const stats = computeStats(
          sheetCtx,
          allBalances,
          totalSalesAll.toNumber(),
          openingStockValue,
          closingStockValue,
          false
        );
        const ws = workbook.addWorksheet("Net Profit Report");
        writeSheet(sheetCtx, ws, stats, periodLabel, false, 0);
      }

      const safeCompanyName = companyName.replace(/[^a-z0-9]/gi, "_");
      const safePeriod = periodLabel.replace(/[^a-z0-9]/gi, "_");
      styleUniversalFinancialWorkbook(workbook, allSheets(workbook), await loadCompanyExcelAppearance(companyId));
      const xlsBuffer = await writeWorkbookBuffer(workbook);
      // Non-fatal audit write: must not corrupt the export response if it fails
      try {
        await logAudit({
          userId: getSessionUserId(req),
          username: req.session.username || getSessionUserId(req),
          companyId,
          action: "export",
          tableName: "reports",
          recordId: null,
          recordIdentifier: `Net Profit Excel — ${periodLabel}`,
          changes: { format: { old: null, new: "xlsx" } },
        });
      } catch (auditErr) {
        logger.error("[NetProfitExcel] audit write failed:", { error: auditErr });
      }
      sendWorkbookBytes(res, xlsBuffer, `NetProfit_${safeCompanyName}_${safePeriod}.xlsx`);
    } catch (error: unknown) {
      logger.error("Net profit Excel export error:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
    }
  });

  // ─── Agent Accounts ──────────────────────────────────────────────────────
}
