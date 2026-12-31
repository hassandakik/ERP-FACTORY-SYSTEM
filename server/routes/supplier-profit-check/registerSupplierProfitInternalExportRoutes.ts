// Extracted from ./export.ts
import { sendFinancialReport } from "../../services/companyReportWorkbook";
import { solidFill } from "../../lib/excelSheet";
import type { Express, Request, Response, RequestHandler } from "express";
import ExcelJS from "exceljs";
import { z } from "zod";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  NAVY,
  GOLD,
  LIGHT_GOLD,
  WHITE,
  GREEN,
  RED,
  YELLOW,
  LIGHT_RED,
  LIGHT_GREEN,
  LIGHT_YELLOW,
  numberOrNull,
  applyHeader,
} from "./exportHelpers";
import { partnerNameIn } from "@shared/partnerName";
import { storage } from "../../storage";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// Sent by useSupplierProfitCheckResults.ts and useSupplierProfitCheckSafeModel.tsx.
// Rows echo the on-screen analysis rows (plus qty and effective prices), so each
// row is a plain map rather than a strict object.
const exportInternalInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z.array(z.record(z.string(), z.unknown())).optional(),
    supplierName: z.string().nullable().optional(),
    fromDate: z.string().nullable().optional(),
    toDate: z.string().nullable().optional(),
    proformaRef: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

/** Status used when the row carries no computed status. */
function fallbackProfitStatus(
  effectiveSell: number | null,
  landingCost: number | null,
  costProfit: number | null
): string {
  if (effectiveSell == null || landingCost == null) return "no_sales_data";
  if ((costProfit ?? 0) > 0) return "gaining";
  return (costProfit ?? 0) < 0 ? "losing" : "break_even";
}

export function registerSupplierProfitInternalExportRoutes(app: Express, officeOnly: RequestHandler[]) {
  app.post(
    "/api/supplier-profit-check/export-internal",
    officeOnly,
    validateRequest(exportInternalInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { rows, supplierName, fromDate, toDate, proformaRef } = req.body;
        if (!Array.isArray(rows)) return res.status(400).json({ message: "rows required" });
        if (rows.length > 10000) return res.status(400).json({ message: "Too many rows to export" });

        const workbook = new ExcelJS.Workbook();
        workbook.creator = "ERP System";
        const sheet = workbook.addWorksheet("Analysis");
        sheet.columns = [
          { width: 14 },
          { width: 34 },
          { width: 12 },
          { width: 15 },
          { width: 15 },
          { width: 14 },
          { width: 15 },
          { width: 15 },
          { width: 14 },
          { width: 13 },
          { width: 12 },
          { width: 13 },
          { width: 18 },
          { width: 18 },
          { width: 18 },
          { width: 17 },
          { width: 15 },
          { width: 15 },
          { width: 15 },
        ];

        const reportSubtitle = () => {
          sheet.mergeCells("A1:S1");
          const title = sheet.getCell("A1");
          title.value = `INTERNAL PROFIT ANALYSIS — ${String(supplierName ?? "")}`;
          title.font = { bold: true, size: 14, color: { argb: WHITE } };
          title.fill = solidFill(NAVY);
          title.alignment = { horizontal: "center", vertical: "middle" };
          sheet.getRow(1).height = 28;

          sheet.mergeCells("A2:S2");
          const subtitle = sheet.getCell("A2");
          subtitle.value = `Date Range: ${fromDate || "All Time"} → ${toDate || "All Time"}   |   Proforma Ref: ${proformaRef || "N/A"}`;
          return subtitle;
        };
        const subtitle = reportSubtitle();
        subtitle.fill = solidFill(LIGHT_GOLD);
        subtitle.font = { color: { argb: NAVY } };
        subtitle.alignment = { horizontal: "center" };

        const headers = reportHeaders(partnerNameIn(await storage.getCompanyById(companyId), "en"));
        const header = sheet.addRow(headers);
        header.eachCell(applyHeader);
        header.height = 28;
        let orderedItemCount = 0;
        let totalQtyOrdered = 0;
        let totalLandingCostSum = 0;
        let totalEstimatedSales = 0;
        let totalEstimatedProfit = 0;
        for (const raw of rows) {
          const resolveRawQty = () => numberOrNull(raw.qty) ?? 0;
          const qty = Math.max(0, resolveRawQty());
          const resolveRawEffectiveSellPrice = () => raw.effectiveSellPrice ?? raw.avgSellingPrice;
          const effectiveSell = numberOrNull(resolveRawEffectiveSellPrice());
          const effectivePo = numberOrNull(raw.effectivePoPrice ?? raw.poPrice);
          const extraPerBale = Math.max(0, numberOrNull(raw.extraCostPerBale) ?? 0);
          const computeProfitMetrics = () => {
            const landingCost =
              numberOrNull(raw.landingCost) ?? (effectivePo != null ? effectivePo + extraPerBale : null);
            const costProfit =
              numberOrNull(raw.costProfit) ??
              (effectiveSell != null && landingCost != null ? effectiveSell - landingCost : null);
            const costProfitPct =
              numberOrNull(raw.costProfitPct) ??
              (costProfit != null && effectiveSell != null && effectiveSell > 0
                ? (costProfit / effectiveSell) * 100
                : null);
            return { landingCost, costProfit, costProfitPct };
          };
          const { landingCost, costProfit, costProfitPct } = computeProfitMetrics();
          const status = String(raw.computedStatus ?? fallbackProfitStatus(effectiveSell, landingCost, costProfit));
          const inventoryAvgCost = numberOrNull(raw.inventoryAvgCost) ?? 0;
          const hassanPrice = numberOrNull(raw.configPrice) ?? 0;
          const hassanProfit = numberOrNull(raw.hassanProfit) ?? hassanPrice - inventoryAvgCost;
          const { totalLandingCost, estimatedSales } = summarizeSales(landingCost, qty, effectiveSell);
          const estimatedProfit = resolveEstimatedProfit(costProfit, qty);

          if (qty > 0) orderedItemCount += 1;
          totalQtyOrdered += qty;
          totalLandingCostSum += totalLandingCost;
          totalEstimatedSales += estimatedSales;
          totalEstimatedProfit += estimatedProfit;

          const appendProfitRow = () =>
            sheet.addRow([
              raw.code,
              raw.name,
              numberOrNull(raw.salesQty) ?? 0,
              effectiveSell ?? "",
              effectivePo ?? "",
              extraPerBale,
              landingCost ?? "",
              costProfit ?? "",
              costProfitPct ?? "",
              status,
              qty,
              totalLandingCost,
              estimatedSales,
              estimatedProfit,
              inventoryAvgCost,
              hassanPrice,
              hassanProfit,
              numberOrNull(raw.currentStock) ?? 0,
              raw.poPriceSource || "missing",
            ]);
          const row = appendProfitRow();

          const fill = rowFill(status);
          const styleReportRow = () => {
            if (fill) {
              row.eachCell((cell) => {
                cell.fill = solidFill(fill);
              });
            }
            const statusCell = row.getCell(10);
            if (status === "gaining") statusCell.font = { bold: true, color: { argb: GREEN } };
            else if (status === "losing") statusCell.font = { bold: true, color: { argb: RED } };
            else if (status === "no_sales_data") statusCell.font = { bold: true, color: { argb: YELLOW } };

            for (const column of [4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18]) {
              row.getCell(column).numFmt = "#,##0.00";
            }
          };
          styleReportRow();
          row.getCell(9).numFmt = '0.00"%"';
          row.getCell(11).numFmt = "#,##0";
        }

        // Reconciliation totals for the ordered quantities, using the same
        // effective landing-cost and sell-price values as the detail rows so the
        // workbook agrees with the totals shown on the analysis page.
        sheet.addRow([]);
        const summary = sheet.addRow([
          "TOTALS",
          `${orderedItemCount} items`,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          totalQtyOrdered,
          totalLandingCostSum,
          totalEstimatedSales,
          totalEstimatedProfit,
        ]);
        summary.eachCell((cell) => {
          cell.font = { bold: true, color: { argb: WHITE } };
          cell.fill = solidFill(NAVY);
          cell.border = { top: { style: "double", color: { argb: GOLD } } };
        });
        summary.getCell(11).numFmt = "#,##0";
        for (const column of [12, 13, 14]) {
          summary.getCell(column).numFmt = "#,##0.00";
        }

        await sendFinancialReport(res, workbook, `profit-analysis-${proformaRef || "export"}.xlsx`, companyId);
      } catch (err: unknown) {
        logger.error("[supplier-profit-check/export-internal]", { error: getErrorMessage(err) });
        sendHttpError(res, err);
      }
    }
  );
}

function reportHeaders(partner: string) {
  return [
    "Item Code",
    "Item Name",
    "Sales Qty",
    "Effective Sell",
    "Dubai Price",
    "Extra / Bale",
    "Landing Cost",
    "Cost Profit",
    "Cost Profit %",
    "Status",
    "Qty to Order",
    "Total Landing Cost",
    "Est. Total Sales",
    "Est. Cost Profit",
    "Inventory Avg Cost",
    `${partner} Price`,
    `${partner} Profit`,
    "Current Stock",
    "PO Price Source",
  ];
}

function rowFill(status: string) {
  return status === "losing"
    ? LIGHT_RED
    : status === "gaining"
      ? LIGHT_GREEN
      : status === "no_sales_data"
        ? LIGHT_YELLOW
        : null;
}

function summarizeSales(landingCost: number | null, qty: number, effectiveSell: number | null) {
  const totalLandingCost = landingCost != null ? qty * landingCost : 0;
  const estimatedSales = effectiveSell != null ? qty * effectiveSell : 0;
  return { totalLandingCost, estimatedSales };
}

function resolveEstimatedProfit(costProfit: number | null, qty: number) {
  return costProfit != null ? qty * costProfit : 0;
}
