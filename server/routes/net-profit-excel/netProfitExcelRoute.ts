import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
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

export function registerNetProfitExcelRoute(app: Express) {
  app.get("/api/reports/net-profit-excel", requireAuth, async (req, res) => {
    try {
      const netProfitExcelFiguresResult = await computeNetProfitExcelFigures(req);
      const {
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
      } = netProfitExcelFiguresResult;

      const { openingStockValue, closingStockValue } = await readNetProfitStockValues({
        companyId,
        startDate,
        endDate,
        ledgerStock,
      });
      const isoDate = (date: Date) => date.toISOString().split("T")[0];
      const today = isoDate(new Date());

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
          const monthVIds = vouchersByMonth.get(mk)!;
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
      styleUniversalFinancialWorkbook(
        workbook,
        workbook.worksheets.map((ws) => ({ name: ws.name }))
      );
      const xlsBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
      // Non-fatal audit write: must not corrupt the export response if it fails
      try {
        await logAudit({
          userId: req.session.userId!,
          username: req.session.username || req.session.userId!,
          companyId: companyId!,
          action: "export",
          tableName: "reports",
          recordId: null,
          recordIdentifier: `Net Profit Excel — ${periodLabel}`,
          changes: { format: { old: null, new: "xlsx" } },
        });
      } catch (auditErr) {
        logger.error("[NetProfitExcel] audit write failed:", { error: auditErr });
      }
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="NetProfit_${safeCompanyName}_${safePeriod}.xlsx"`);
      res.setHeader("Content-Length", xlsBuffer.byteLength);
      res.end(xlsBuffer);
    } catch (error: unknown) {
      if (error instanceof HttpError) {
        if (!res.headersSent) res.status(error.statusCode).json({ message: error.message });
        return;
      }
      logger.error("Net profit Excel export error:", { error: error });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // ─── Agent Accounts ──────────────────────────────────────────────────────
}
