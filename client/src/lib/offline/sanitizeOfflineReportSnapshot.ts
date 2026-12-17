import { offlineError } from "./offlineError";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import {
  hasUnexpectedParams,
  isObjectValue,
  isPlainObject,
  pick,
  pickEach,
  pickObject,
  requirePlainObject,
  type Row,
  type SnapshotSanitizeInput,
  type SnapshotSanitizer,
} from "./offlineSnapshotSanitizeShared";

const SALES_SUMMARY_SCOPE_FIELDS = [
  "startDate",
  "endDate",
  "grouping",
  "mergeView",
  "profitFilter",
  "search",
  "locationIds",
  "stockGroupIds",
];
const SALES_SUMMARY_GROUP_FIELDS = [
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
const SALES_SUMMARY_TOTAL_FIELDS = [
  "itemCount",
  "totalQty",
  "totalSales",
  "totalCost",
  "totalConfiguredCost",
  "costProfit",
  "configuredProfit",
];

function sanitizeSalesSummary({ path, parsed }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_SALES_SUMMARY_SHAPE");
  if (!Array.isArray(record.groups)) throw offlineError("OFFLINE_SALES_SUMMARY_GROUPS");
  return JSON.stringify({
    ...(path === OFFLINE_API.reports.salesSummary
      ? {
          ...pick(record, ["basisVersion", "companyId", "capturedAt", "complete"]),
          scope: pickObject(record.scope, SALES_SUMMARY_SCOPE_FIELDS),
        }
      : {}),
    groups: pickEach(record.groups, SALES_SUMMARY_GROUP_FIELDS),
    totals: pickObject(record.totals, SALES_SUMMARY_TOTAL_FIELDS),
  });
}

const STOCK_IN_SALES_FIELDS = [
  "openingStockQty",
  "stockInQty",
  "stockOutQty",
  "closingStockQty",
  "closingStockValue",
  "totalSales",
  "costProfit",
];

function sanitizeStockInSales({ parsed }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_STOCK_IN_SALES_SHAPE");
  if (!Array.isArray(record.rows) || !isObjectValue(record.summary)) throw offlineError("OFFLINE_STOCK_IN_SALES_ROWS");
  return JSON.stringify({
    rows: pickEach(record.rows, ["periodKey", "periodStart", "periodEnd", ...STOCK_IN_SALES_FIELDS]),
    summary: pick(record.summary as Row, STOCK_IN_SALES_FIELDS),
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

function pickSalesDetailRow(row: unknown, kind: "in" | "out") {
  if (!isObjectValue(row)) throw offlineError("OFFLINE_SALES_DETAIL_ROW");
  return pick(
    row as Row,
    kind === "in"
      ? ["activityDate", "locationName", "stockItemName", "quantity", "totalValue"]
      : ["activityDate", "locationName", "stockItemName", "quantity", "totalSales"]
  );
}

/** One bounded stock-in or stock-out page; stock-out sales are presented as totalValue. */
function salesDetailPage(value: unknown, kind: "in" | "out", limit: number) {
  if (!isObjectValue(value) || !Array.isArray((value as Row).rows)) throw offlineError("OFFLINE_SALES_DETAIL_ROWS");
  const page = value as Row;
  const rows = page.rows as unknown[];
  if (rows.length > limit) throw offlineError("OFFLINE_SALES_DETAIL_LIMIT");
  return {
    ...pick(page, ["total", "page", "limit", "totalPages", "truncated"]),
    rows: rows
      .map((row) => pickSalesDetailRow(row, kind))
      .map((row) => (kind === "out" ? { ...row, totalValue: row.totalSales, totalSales: undefined } : row)),
  };
}

function sanitizeSalesDetail({ parsedUrl, parsed }: SnapshotSanitizeInput): string {
  const limit = Number(parsedUrl.searchParams.get("limit"));
  if (
    parsedUrl.searchParams.has("exportAll") ||
    hasUnexpectedParams(parsedUrl, SALES_DETAIL_PARAMS) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !isPlainObject(parsed)
  )
    throw offlineError("OFFLINE_SALES_DETAIL_SCOPE");
  const record = parsed;
  return JSON.stringify({
    generatedAt: record.generatedAt,
    period: record.period,
    revision: typeof record.revision === "string" ? record.revision : undefined,
    stockIn: salesDetailPage(record.stockIn, "in", limit),
    stockOut: salesDetailPage(record.stockOut, "out", limit),
  });
}

function sanitizeLedgerPeriod({ parsed }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_LEDGER_PERIOD_SHAPE");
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

function sanitizeLedgerMonthly({ parsed }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_LEDGER_MONTHLY_SHAPE");
  if (!Array.isArray(record.months)) throw offlineError("OFFLINE_LEDGER_MONTHLY_MONTHS");
  return JSON.stringify({
    account: pickObject(record.account, ["id", "code", "name"]),
    ...pick(record, ["openingBalance"]),
    months: pickEach(record.months, ["month", "monthName", "debit", "credit", "closingBalance"]),
    grandTotal: pickObject(record.grandTotal, ["debit", "credit", "closingBalance"]),
    dateRange: pickObject(record.dateRange, ["startDate", "endDate"]),
  });
}

function sanitizeLocationMovements({ parsed }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_LOCATION_MOVEMENT_SHAPE");
  if (!Array.isArray(record.transactions)) throw offlineError("OFFLINE_LOCATION_MOVEMENT_TRANSACTIONS");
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

/** Sales and stock-in-sales report sanitizers, by exact path. */
export const reportSnapshotSanitizers: ReadonlyArray<readonly [string, SnapshotSanitizer]> = [
  [OFFLINE_API.salesSummary, sanitizeSalesSummary],
  [OFFLINE_API.reports.salesSummary, sanitizeSalesSummary],
  [OFFLINE_API.stockInSales, sanitizeStockInSales],
  [OFFLINE_API.salesDetail, sanitizeSalesDetail],
];

/** Ledger and location-movement report sanitizers, matched by pattern. */
export const reportSnapshotPatternSanitizers: ReadonlyArray<readonly [RegExp, SnapshotSanitizer]> = [
  [/^\/api\/reports\/ledger-vouchers\/\d+\/\d{4}\/(?:[1-9]|1[0-2])$/, sanitizeLedgerPeriod],
  [/^\/api\/reports\/ledger-monthly-summary\/\d+$/, sanitizeLedgerMonthly],
  [/^\/api\/locations\/\d+\/stock-items\/\d+\/vouchers\/\d{4}\/(?:[1-9]|1[0-2])$/, sanitizeLocationMovements],
];
