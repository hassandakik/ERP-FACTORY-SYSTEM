import { XL } from "@shared/reportColors";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { defined } from "@shared/defined";
import type { ExcelJS } from "@/lib/excelHelper";
import type { UniversalExcelColumn } from "@shared/universal-excel/engine";
import { format } from "date-fns";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { projectSalesReportItemToZmw } from "../salesreportdetail/projectSalesReportItemToZmw";
import type { SalesReportItem } from "./types";
import { salesReportText } from "@/i18n/catalog/sales-report";

/**
 * Detailed ERP sales report. The shared engine owns its layout while original
 * financial calculations, percentage representation and profit/loss colors
 * remain exactly controlled by this report.
 */
export async function exportSalesReportExcel(
  salesData: SalesReportItem[],
  partner: { partner: string },
  projection?: UsdReportProjection
) {
  const [{ writeFile }, { buildUniversalExcelWorkbook }] = await Promise.all([
    import("@/lib/excelHelper"),
    import("@shared/universal-excel/engine"),
  ]);
  const currencyCode = projection?.currencyCode ?? "USD";
  const money = excelNumberFormat("money", { currencyCode });
  const rate = projection?.amount(1);
  const nativeZmw = currencyCode === "ZMW" && rate != null && rate > 0;
  const project = (amount: number) => (nativeZmw || !projection ? amount : projection.amount(amount));
  const columns = salesReportColumns(money, partner);
  const rows = salesData.map((source) => {
    const item = nativeZmw && rate != null ? projectSalesReportItemToZmw(source, rate) : source;
    return {
      location: item.locationName || "N/A",
      itemCode: item.stockItemCode || "",
      itemName: item.stockItemName,
      quantity: reportNumber(item.quantity),
      soldPrice: project(reportNumber(item.actualSellingPrice)),
      costPrice: project(reportNumber(item.costPrice)),
      hassansPrice: project(reportNumber(item.configuredSellingPrice)),
      unitProfit: project(reportNumber(item.actualSellingPrice) - reportNumber(item.costPrice)),
      totalSales: project(reportNumber(item.totalSales)),
      totalCost: project(reportNumber(item.totalCost)),
      costProfit: project(reportNumber(item.costProfit)),
      costPercent: item.costProfitPercentage,
      hassansProfit: project(item.configuredProfit),
      hassansPercent: item.configuredProfitPercentage,
    };
  });
  const { workbook } = buildUniversalExcelWorkbook({
    schemaVersion: 1,
    mode: "report",
    appearance: await optionalSpecializedExcelAppearance(),
    title: salesReportText("sales-report.detailedSalesReport"),
    currencyCode,
    sheets: [
      {
        kind: "table",
        name: salesReportText("sales-report.detailedSalesReport"),
        columns,
        rows,
      },
    ],
  });

  applyProfitColors(
    defined(
      workbook.getWorksheet(salesReportText("sales-report.detailedSalesReport")),
      "Detailed Sales Report worksheet"
    ),
    rows.length
  );

  const fileName = "detailed-sales-report-" + format(new Date(), "yyyy-MM-dd") + ".xlsx";
  await writeFile(workbook, fileName);
}

function reportNumber(value: string | number | null | undefined): number {
  return Number(value || 0);
}

function salesReportColumns(money: string, partner: { partner: string }): UniversalExcelColumn[] {
  return [
    { key: "location", header: salesReportText("sales-report.location"), width: 15 },
    { key: "itemCode", header: salesReportText("sales-report.itemCode"), width: 15 },
    { key: "itemName", header: salesReportText("sales-report.itemName"), width: 30 },
    { key: "quantity", header: salesReportText("sales-report.quantity"), type: "decimal", width: 10 },
    { key: "soldPrice", header: salesReportText("sales-report.soldPrice"), type: "money", numFmt: money, width: 12 },
    { key: "costPrice", header: salesReportText("sales-report.costPrice"), type: "money", numFmt: money, width: 12 },
    {
      key: "hassansPrice",
      header: salesReportText("sales-report.hassanSPrice", partner),
      type: "money",
      numFmt: money,
      width: 14,
    },
    { key: "unitProfit", header: salesReportText("sales-report.unitProfit"), type: "money", numFmt: money, width: 12 },
    { key: "totalSales", header: salesReportText("sales-report.totalSales"), type: "money", numFmt: money, width: 12 },
    { key: "totalCost", header: salesReportText("sales-report.totalCost"), type: "money", numFmt: money, width: 12 },
    { key: "costProfit", header: salesReportText("sales-report.costProfit"), type: "money", numFmt: money, width: 12 },
    // Source percentages are already in units 0–100. Do not multiply by 100.
    { key: "costPercent", header: salesReportText("sales-report.cost3"), type: "decimal", numFmt: '0.0"%"', width: 10 },
    {
      key: "hassansProfit",
      header: salesReportText("sales-report.hassanSProfit", partner),
      type: "money",
      numFmt: money,
      width: 14,
    },
    {
      key: "hassansPercent",
      header: salesReportText("sales-report.hassanS2", partner),
      type: "decimal",
      numFmt: '0.0"%"',
      width: 12,
    },
  ];
}

function applyProfitColors(worksheet: ExcelJS.Worksheet, rowCount: number) {
  // Preserve the existing red-loss/green-profit signal without changing
  // accounting figures or creating extra columns.
  const profitColumns = [8, 11, 12, 13, 14];
  for (let i = 0; i < rowCount; i += 1) {
    const row = worksheet.getRow(i + 6);
    for (const col of profitColumns) {
      const cell = row.getCell(col);
      const value = typeof cell.value === "number" ? cell.value : 0;
      if (value < 0) cell.font = { name: "Aptos", color: { argb: XL.danger } };
      else if (value > 0) cell.font = { name: "Aptos", color: { argb: XL.success } };
    }
  }
}
