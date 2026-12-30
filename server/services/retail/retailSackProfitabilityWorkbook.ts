import { column, excelDocumentDate, type SackWorkbookScope } from "./shared/retailSackWorkbookColumns";
import type { SackProfitMetrics, SackProfitReport } from "@shared/retailSackProfitability";
import {
  buildUniversalExcelWorkbook,
  UNIVERSAL_EXCEL_SCHEMA_VERSION,
  type UniversalExcelRecord,
  type UniversalExcelTableSheet,
} from "@shared/universal-excel/engine";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { defined } from "@shared/defined";

type Measure = {
  key: keyof SackProfitMetrics;
  label: string;
  type: "integer" | "money" | "percentage";
};
const measures: readonly Measure[] = [
  { key: "originalQuantity", label: "Original pieces", type: "integer" },
  {
    key: "soldQuantity",
    label: "Pieces sold, net of returns",
    type: "integer",
  },
  { key: "remainingQuantity", label: "Remaining pieces", type: "integer" },
  {
    key: "inTransitQuantity",
    label: "Of remaining, in transit",
    type: "integer",
  },
  { key: "lostQuantity", label: "Pieces written off", type: "integer" },
  { key: "originalCost", label: "Original sack cost", type: "money" },
  { key: "salesRevenue", label: "Net sales revenue", type: "money" },
  { key: "costOfGoodsSold", label: "Cost of goods sold", type: "money" },
  { key: "grossProfit", label: "Realized gross profit", type: "money" },
  { key: "grossMarginPct", label: "Gross profit margin", type: "percentage" },
  { key: "sellThroughPct", label: "Sell-through", type: "percentage" },
  { key: "remainingCost", label: "Remaining inventory cost", type: "money" },
  { key: "lossCost", label: "Cost of write-offs", type: "money" },
];

function measureValue(row: SackProfitMetrics, metric: Measure) {
  const value = row[metric.key];
  return metric.type === "percentage" && value !== null ? Number(value) / 100 : value;
}

function metrics(row: SackProfitMetrics): UniversalExcelRecord {
  return Object.fromEntries(measures.map((m) => [m.key, measureValue(row, m)]));
}

function measureFormat(m: Measure, currencyCode: string) {
  if (m.type === "integer") return excelNumberFormat("count");
  if (m.type === "percentage") return excelNumberFormat("percentage");
  return excelNumberFormat("money", {
    currencyCode,
    negativeStyle: "parentheses",
    colorBySign: m.key === "grossProfit",
  });
}

type MetricColumns = UniversalExcelTableSheet["columns"];

function sackSheet(
  report: SackProfitReport,
  metricColumns: MetricColumns,
  totals: UniversalExcelRecord
): UniversalExcelTableSheet {
  return {
    kind: "table",
    name: "Sacks",
    columns: [
      column("reference", "Sack reference", 26),
      column("sackId", "Sack ID", 13, "integer"),
      column("code", "Sack code", 22),
      column("supplierId", "Supplier ID", 14, "integer"),
      column("supplier", "Supplier", 30),
      column("baleType", "Bale type", 25),
      column("article", "Article code", 18),
      column("date", "Import date", 16, "date"),
      column("status", "Status", 15),
      ...metricColumns,
    ],
    rows: report.rows.map((s) => ({
      reference: s.sackReference,
      sackId: s.sackId,
      code: s.sackCode,
      supplierId: s.supplierId,
      supplier: s.supplierName,
      baleType: s.baleType ?? "Unspecified",
      article: s.articleCode,
      date: excelDocumentDate(s.importDate),
      status: s.status.charAt(0).toUpperCase() + s.status.slice(1),
      ...metrics(s),
    })),
    footer: { reference: "Total", ...totals },
  };
}

function itemSheet(report: SackProfitReport, metricColumns: MetricColumns): UniversalExcelTableSheet {
  const sackById = new Map(report.rows.map((sack) => [sack.sackId, sack]));
  return {
    kind: "table",
    name: "Items by location",
    columns: [
      column("reference", "Sack reference", 26),
      column("sackId", "Sack ID", 13, "integer"),
      column("row", "Source item row", 17, "integer"),
      column("name", "Item name", 33),
      column("sku", "SKU", 22),
      column("barcode", "Barcode", 23),
      column("category", "Category", 22),
      column("locationId", "Location ID", 14, "integer"),
      column("location", "Location", 24),
      column("sellingPrice", "Item selling price", 19, "money"),
      ...metricColumns,
    ],
    rows: report.items.map((item) => {
      const sack = sackById.get(item.sackId);
      if (!sack) throw new Error("Item drilldown requires its source sack in the export");
      return {
        reference: sack.sackReference,
        sackId: sack.sackId,
        row: item.rowNumber,
        name: item.name,
        sku: item.sku,
        barcode: item.barcode,
        category: item.category,
        locationId: item.locationId,
        location: item.locationName,
        sellingPrice: item.sellingPrice,
        ...metrics(item),
      };
    }),
  };
}

/** Receives the same fully scoped read model used by the report. Aggregates
 * are the server's booked and allocated totals, including receipts with no items yet. */
export function buildRetailSackProfitabilityWorkbook(report: SackProfitReport, scope: SackWorkbookScope = {}) {
  if (
    report.nextOffset !== null ||
    report.nextItemOffset !== null ||
    report.rows.length !== report.total ||
    report.items.length !== report.itemTotal
  ) {
    throw new Error("Excel export requires the complete filtered sack and item results");
  }

  const metricColumns = measures.map((m) => ({
    ...column(m.key, m.label, 21, m.type),
    numFmt: measureFormat(m, report.currency),
  }));
  const totals = metrics(report.summary);
  const summary: UniversalExcelTableSheet = {
    kind: "table",
    name: "Summary",
    autoFilter: false,
    columns: [column("measure", "Measure", 33), column("value", "Value", 27, "decimal")],
    rows: measures.map((m) => ({
      measure: m.label,
      value: measureValue(report.summary, m),
    })),
  };
  const suppliers: UniversalExcelTableSheet = {
    kind: "table",
    name: "By supplier",
    columns: [column("supplier", "Supplier", 32), column("id", "Supplier ID", 14, "integer"), ...metricColumns],
    rows: report.suppliers.map((group) => ({
      supplier: group.label,
      id: group.key,
      ...metrics(group),
    })),
    footer: { supplier: "Total", ...totals },
  };
  const baleTypes: UniversalExcelTableSheet = {
    kind: "table",
    name: "By bale type",
    columns: [column("type", "Bale type", 32), ...metricColumns],
    rows: report.baleTypes.map((group) => ({
      type: group.label,
      ...metrics(group),
    })),
    footer: { type: "Total", ...totals },
  };
  const { workbook, results } = buildUniversalExcelWorkbook({
    mode: "report",
    schemaVersion: UNIVERSAL_EXCEL_SCHEMA_VERSION,
    title: "Sack profitability",
    companyName: scope.companyName,
    filters: scope.filters,
    appearance: scope.appearance,
    currencyCode: report.currency,
    exportedAt: new Date(report.asOf),
    sheets: [summary, sackSheet(report, metricColumns, totals), suppliers, baleTypes, itemSheet(report, metricColumns)],
  });
  const summaryHeaderRow = defined(results[0].headerRow, "summary header row");
  const summarySheet = defined(workbook.getWorksheet(summary.name), "summary worksheet");
  measures.forEach((m, index) => {
    summarySheet.getCell(summaryHeaderRow + index + 1, 2).numFmt = measureFormat(m, report.currency);
  });
  return workbook;
}
