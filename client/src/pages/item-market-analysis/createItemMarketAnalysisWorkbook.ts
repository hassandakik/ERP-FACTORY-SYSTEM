import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type { ExcelJS } from "@/lib/excelHelper";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
// Extracted from ./itemMarketAnalysisExport.ts
import type { MarketRow, ProfitDirectionFilter } from "./itemMarketAnalysisParts";
import { itemMarketAnalysisText } from "@/i18n/catalog/item-market-analysis";

export type MarketStatus = MarketRow["marketStatus"];

export interface GroupedMarketExportRow {
  itemKey: string;
  code: string;
  name: string;
  stockGroupName: string | null;
  companyRows: MarketRow[];
  importCount: number;
  importedQty: number;
  purchaseValue: number | null;
  weightedPurchaseCost: number | null;
  purchaseValueWithOffloading: number | null;
  weightedPurchaseCostWithOffloading: number | null;
  purchaseCurrencies: string[];
  soldQty: number;
  revenue: number;
  historicalCost: number;
  profit: number;
  avgSellingPrice: number;
  profitPerUnit: number;
  marginPct: number;
  marketStatus: MarketStatus;
}

export interface SalePriceExportRow {
  companyId: number;
  stockItemId: number;
  activityType: "sale" | "return";
  unitPrice: number;
  quantity: number;
  revenue: number;
  profit: number;
  transactionCount: number;
}

export interface ItemMarketExportOptions {
  groups: GroupedMarketExportRow[];
  rows: MarketRow[];
  companySummaries: Array<{
    companyId: number;
    companyCode: string;
    companyName: string;
    itemCount: number;
    importedQty: number;
    soldQty: number;
    revenue: number;
    profit: number;
    marginPct: number;
  }>;
  summary: {
    itemCount: number;
    importedQty: number;
    soldQty: number;
    revenue: number;
    profit: number;
    marginPct: number;
  };
  salePriceRows: SalePriceExportRow[];
  startDate?: string;
  endDate?: string;
  search: string;
  stockGroups: string[];
  companyNames: string[];
  profitDirection: ProfitDirectionFilter;
  includeOffloadingCost: boolean;
  generatedAt?: string;
  viewingProjection?: UsdReportProjection;
}

export type ExcelValue = number | string | null;

type Column = { header: string; key: string; width: number; numFmt?: string };

function moneyFormat(currencyCode: string) {
  return excelNumberFormat("money", { currencyCode, negativeStyle: "parentheses" }).replace(";(", ";[Red](");
}

const quantityFormat = excelNumberFormat("decimal", { negativeStyle: "parentheses" }).replace(";(", ";[Red](");

const percentFormat = '0.00"%"';

const purchaseFields = new Set(["purchaseValue", "purchaseAverage", "purchaseWithOffloading", "averageWithOffloading"]);
const moneyFields = new Set(["historicalCost", "avgSell", "revenue", "profit", "profitPerUnit", "unitPrice"]);
const pctFields = new Set(["marginPct"]);
const integerFields = new Set([
  "companyId",
  "stockItemId",
  "stockGroupId",
  "companyCount",
  "importCount",
  "itemCount",
  "transactionCount",
]);
const unitPriceFields = new Set(["avgSell", "profitPerUnit", "unitPrice", "purchaseAverage", "averageWithOffloading"]);
function formatFor(key: string, entry: Record<string, ExcelValue>, currencyCode: string): string {
  if (pctFields.has(key)) return percentFormat;
  if (integerFields.has(key)) return "0";
  if (purchaseFields.has(key)) {
    const currency = typeof entry.currencies === "string" ? entry.currencies.trim().toUpperCase() : "";
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(currency)) return "#,##0.00";
    return excelNumberFormat(unitPriceFields.has(key) ? "unit-price" : "money", { currencyCode: currency });
  }
  if (moneyFields.has(key)) {
    return unitPriceFields.has(key) ? excelNumberFormat("unit-price", { currencyCode }) : moneyFormat(currencyCode);
  }
  return quantityFormat;
}

export function projectItemMarketMoney(
  entry: Record<string, ExcelValue>,
  projection?: UsdReportProjection
): Record<string, ExcelValue> {
  if (!projection) return entry;
  return Object.fromEntries(
    Object.entries(entry).map(([key, value]) => [key, moneyFields.has(key) ? projection.amount(value) : value])
  );
}

export async function createItemMarketAnalysisWorkbook(options: ItemMarketExportOptions) {
  const projection = options.viewingProjection;
  const currencyCode = projection?.currencyCode ?? "USD";
  const numberFormat = moneyFormat(currencyCode);
  // Load the large Excel library only when the user clicks Export.
  const { ExcelJS, writeFile } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Business OS";
  workbook.subject = "Filtered Item Market Analysis";
  workbook.created = new Date();

  const navy = "17324D";
  const cyan = "D9F0F4";
  const pale = "F4F7FA";
  function addDataSheet(name: string, columns: Column[], values: Record<string, ExcelValue>[]) {
    const sheet = workbook.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1, xSplit: 2 }],
    });
    sheet.columns = columns.map((column) =>
      moneyFields.has(column.key)
        ? {
            ...column,
            header: column.header.includes("(USD)")
              ? column.header.replace("(USD)", `(${currencyCode})`)
              : currencyCode === "USD"
                ? column.header
                : `${column.header} (${currencyCode})`,
          }
        : column
    );
    const header = sheet.getRow(1);
    header.height = 30;
    header.font = { name: "Aptos", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + navy } };
    header.alignment = { vertical: "middle", wrapText: true };

    values.forEach((entry, i) => {
      const row = sheet.addRow(projectItemMarketMoney(entry, projection));
      row.height = 20;
      if (i % 2 === 1) {
        row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + pale } };
      }
      for (let column = 1; column <= columns.length; column++) {
        const cell = row.getCell(column);
        const key = columns[column - 1].key;
        cell.alignment = { vertical: "middle" };
        if (typeof cell.value === "number") {
          cell.numFmt = columns[column - 1].numFmt ?? formatFor(key, entry, currencyCode);
        }
        if (key === "profit" && typeof cell.value === "number") {
          cell.font = { color: { argb: cell.value < 0 ? "FFB4232B" : "FF167A55" }, bold: true };
        }
      }
    });
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    sheet.getRow(1).eachCell((cell) => {
      cell.border = { bottom: { style: "medium", color: { argb: "FF" + cyan } } };
    });
    return sheet;
  }

  writeMarketOverview(workbook, options, currencyCode, numberFormat);
  return { writeFile, workbook, addDataSheet };
}

function writeMarketOverview(
  workbook: ExcelJS.Workbook,
  options: ItemMarketExportOptions,
  currencyCode: string,
  numberFormat: string
) {
  const projection = options.viewingProjection;
  const navy = "17324D";
  const pale = "F4F7FA";
  const overview = workbook.addWorksheet("Overview", {
    views: [{ state: "frozen", ySplit: 3 }],
  });
  overview.columns = [{ width: 27 }, { width: 54 }, { width: 22 }, { width: 22 }];
  overview.mergeCells("A1:D2");
  const title = overview.getCell("A1");
  title.value = "ITEM MARKET ANALYSIS";
  title.font = { name: "Aptos Display", size: 18, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + navy } };
  title.alignment = { vertical: "middle", indent: 1 };
  overview.getRow(1).height = 27;
  overview.getRow(2).height = 18;

  const metadata: Array<[string, string | number]> = overviewFacts(options);
  metadata.forEach(([key, value], i) => {
    const line = i + 4;
    overview.getCell(line, 1).value = key;
    overview.getCell(line, 1).font = { bold: true };
    overview.getCell(line, 2).value = value;
    if (i % 2) {
      overview.getRow(line).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + pale } };
    }
  });
  const metricStart = 17;
  overview.getCell(metricStart, 1).value = "FILTERED TOTALS";
  overview.getCell(metricStart, 1).font = { bold: true, color: { argb: "FF" + navy }, size: 13 };
  const metrics: Array<[string, number]> = [
    [itemMarketAnalysisText("item-market-analysis.items"), options.summary.itemCount],
    [itemMarketAnalysisText("item-market-analysis.importedQty"), options.summary.importedQty],
    [itemMarketAnalysisText("item-market-analysis.soldQty"), options.summary.soldQty],
    [`Revenue (${currencyCode})`, options.summary.revenue],
    [itemMarketAnalysisText("item-market-analysis.historicalProfit", { currencyCode }), options.summary.profit],
    [itemMarketAnalysisText("item-market-analysis.margin2"), options.summary.marginPct],
  ];
  metrics.forEach(([name, value], i) => {
    overview.getCell(metricStart + 1 + i, 1).value = name;
    const cell = overview.getCell(metricStart + 1 + i, 2);
    cell.value = i === 3 || i === 4 ? (projection ? projection.amount(value) : value) : value;
    cell.numFmt = i === 5 ? percentFormat : i >= 3 ? numberFormat : quantityFormat;
    cell.font = { bold: true };
  });
  overview.getCell(26, 1).value =
    "Source: historic report results under authorized company and location access. Purchase figures are native currency; mixed currencies are not summed. Revenue, cost of sales, and historical profit use viewing-currency equivalents of the USD report values; original purchases remain native.";
  overview.mergeCells("A26:D27");
  overview.getCell("A26").alignment = { wrapText: true, vertical: "top" };
  overview.getCell("A26").font = { italic: true, color: { argb: "FF555F6B" }, size: 10 };
}

function overviewFacts(options: ItemMarketExportOptions): [string, string | number][] {
  return [
    [
      itemMarketAnalysisText("item-market-analysis.fromDate"),
      options.startDate || itemMarketAnalysisText("item-market-analysis.allTime"),
    ],
    [
      itemMarketAnalysisText("item-market-analysis.toDate"),
      options.endDate || itemMarketAnalysisText("item-market-analysis.allTime"),
    ],
    [itemMarketAnalysisText("item-market-analysis.companies2"), options.companyNames.join(", ")],
    [
      itemMarketAnalysisText("item-market-analysis.stockGroups2"),
      options.stockGroups.length ? options.stockGroups.join(", ") : itemMarketAnalysisText("item-market-analysis.all"),
    ],
    [
      itemMarketAnalysisText("item-market-analysis.search"),
      options.search || itemMarketAnalysisText("item-market-analysis.none"),
    ],
    [
      itemMarketAnalysisText("item-market-analysis.profitFilter"),
      options.profitDirection === "all" ? itemMarketAnalysisText("item-market-analysis.all") : options.profitDirection,
    ],
    [
      itemMarketAnalysisText("item-market-analysis.purchaseCostView"),
      options.includeOffloadingCost
        ? itemMarketAnalysisText("item-market-analysis.costOffloading2")
        : itemMarketAnalysisText("item-market-analysis.costOnly2"),
    ],
    [itemMarketAnalysisText("item-market-analysis.reportGeneratedUtc"), options.generatedAt || ""],
    [itemMarketAnalysisText("item-market-analysis.workbookExportedUtc"), new Date().toISOString()],
    [itemMarketAnalysisText("item-market-analysis.visibleItemCodes"), options.summary.itemCount],
    [itemMarketAnalysisText("item-market-analysis.companyItemRecords"), options.rows.length],
  ];
}
