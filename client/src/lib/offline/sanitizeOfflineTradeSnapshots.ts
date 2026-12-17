/** Sanitizers for offline sales summaries, stock-in sales and ledger captures. */
import {
  hasOtherParams,
  isPlainObject,
  objectRecord,
  pick,
  pickEach,
  pickObject,
  type Row,
  type SanitizeInput,
} from "./sanitizeOfflineSnapshotShared";
import { offlineApi } from "@/lib/api/offlineEndpoints";

const SALES_SUMMARY_GROUP_KEYS = [
  "date",
  "dateKey",
  "displayDate",
  "totalSales",
  "totalCost",
  "totalConfiguredCost",
  "costProfit",
  "configuredProfit",
  "itemCount",
  "totalQty",
  "isCreditSale",
  "hasMixedSales",
];
const SALES_SUMMARY_TOTAL_KEYS = [
  "itemCount",
  "totalQty",
  "totalSales",
  "totalCost",
  "totalConfiguredCost",
  "costProfit",
  "configuredProfit",
];
const SALES_SUMMARY_SCOPE_KEYS = [
  "startDate",
  "endDate",
  "grouping",
  "mergeView",
  "profitFilter",
  "search",
  "locationIds",
  "stockGroupIds",
];

/** The prepared offline sales summary also keeps its basis and the scope it was captured for. */
const salesSummaryBasis = (path: string, record: Row) =>
  path === offlineApi.offlineSalesSummary
    ? {
        ...pick(record, ["basisVersion", "companyId", "capturedAt", "complete"]),
        scope: pickObject(record.scope, SALES_SUMMARY_SCOPE_KEYS),
      }
    : {};

export function sanitizeSalesSummary({ path, parsed }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_SALES_SUMMARY_SHAPE");
  if (!Array.isArray(record.groups)) throw new Error("OFFLINE_SALES_SUMMARY_GROUPS");
  return JSON.stringify({
    ...salesSummaryBasis(path, record),
    groups: pickEach(record.groups, SALES_SUMMARY_GROUP_KEYS),
    totals: pickObject(record.totals, SALES_SUMMARY_TOTAL_KEYS),
  });
}

const STOCK_IN_SALES_KEYS = [
  "openingStockQty",
  "stockInQty",
  "stockOutQty",
  "closingStockQty",
  "closingStockValue",
  "totalSales",
  "costProfit",
];

export function sanitizeStockInSales({ parsed }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_STOCK_IN_SALES_SHAPE");
  if (!Array.isArray(record.rows) || !record.summary || typeof record.summary !== "object")
    throw new Error("OFFLINE_STOCK_IN_SALES_ROWS");
  return JSON.stringify({
    rows: pickEach(record.rows, ["periodKey", "periodStart", "periodEnd", ...STOCK_IN_SALES_KEYS]),
    summary: pick(record.summary as Row, STOCK_IN_SALES_KEYS),
  });
}

const SALES_DETAIL_PARAMS = [
  "startDate",
  "endDate",
  "locationIds",
  "stockGroupIds",
  "search",
  "stockInPage",
  "stockOutPage",
  "limit",
];

function salesDetailRow(row: unknown, kind: "in" | "out") {
  if (!row || typeof row !== "object") throw new Error("OFFLINE_SALES_DETAIL_ROW");
  const kept = pick(
    row as Row,
    kind === "in"
      ? ["activityDate", "locationName", "stockItemName", "quantity", "totalValue"]
      : ["activityDate", "locationName", "stockItemName", "quantity", "totalSales"]
  );
  return kind === "out" ? { ...kept, totalValue: kept.totalSales, totalSales: undefined } : kept;
}

function salesDetailPage(value: unknown, kind: "in" | "out", limit: number) {
  if (!value || typeof value !== "object" || !Array.isArray((value as Row).rows))
    throw new Error("OFFLINE_SALES_DETAIL_ROWS");
  const p = value as Row;
  const rows = p.rows as unknown[];
  if (rows.length > limit) throw new Error("OFFLINE_SALES_DETAIL_LIMIT");
  return {
    ...pick(p, ["total", "page", "limit", "totalPages", "truncated"]),
    rows: rows.map((row) => salesDetailRow(row, kind)),
  };
}

export function sanitizeSalesDetail({ parsedUrl, parsed }: SanitizeInput): string {
  const limit = Number(parsedUrl.searchParams.get("limit"));
  if (
    parsedUrl.searchParams.has("exportAll") ||
    hasOtherParams(parsedUrl, SALES_DETAIL_PARAMS) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !isPlainObject(parsed)
  )
    throw new Error("OFFLINE_SALES_DETAIL_SCOPE");
  const record = parsed as Row;
  return JSON.stringify({
    generatedAt: record.generatedAt,
    period: record.period,
    revision: typeof record.revision === "string" ? record.revision : undefined,
    stockIn: salesDetailPage(record.stockIn, "in", limit),
    stockOut: salesDetailPage(record.stockOut, "out", limit),
  });
}

export function sanitizeLedgerPeriod({ parsed }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_LEDGER_PERIOD_SHAPE");
  return JSON.stringify({
    ...pick(record, [
      "companyId",
      "startDate",
      "endDate",
      "month",
      "monthName",
      "year",
      "openingBalance",
      "closingBalance",
    ]),
    account: pickObject(record.account, ["id", "code", "name"]),
    totals: pickObject(record.totals, ["debit", "credit"]),
  });
}

export function sanitizeLedgerMonthly({ parsed }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_LEDGER_MONTHLY_SHAPE");
  if (!Array.isArray(record.months)) throw new Error("OFFLINE_LEDGER_MONTHLY_MONTHS");
  return JSON.stringify({
    account: pickObject(record.account, ["id", "code", "name"]),
    ...pick(record, ["openingBalance"]),
    months: pickEach(record.months, ["month", "monthName", "debit", "credit", "closingBalance"]),
    grandTotal: pickObject(record.grandTotal, ["debit", "credit", "closingBalance"]),
    dateRange: pickObject(record.dateRange, ["startDate", "endDate"]),
  });
}

export function sanitizeLocationMovements({ parsed }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_LOCATION_MOVEMENT_SHAPE");
  if (!Array.isArray(record.transactions)) throw new Error("OFFLINE_LOCATION_MOVEMENT_TRANSACTIONS");
  return JSON.stringify({
    stockItem: pickObject(record.stockItem, ["id", "code", "name", "uom"]),
    location: pickObject(record.location, ["id", "code", "name"]),
    ...pick(record, ["year", "month", "monthName"]),
    transactions: pickEach(record.transactions, [
      "date",
      "vchType",
      "inwardQty",
      "outwardQty",
      "closingQty",
      "isOpeningBalance",
    ]),
    totals: pickObject(record.totals, ["inwardQty", "outwardQty", "closingQty"]),
  });
}
