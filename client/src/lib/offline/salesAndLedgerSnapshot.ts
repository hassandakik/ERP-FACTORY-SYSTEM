import { isSnapshotRow, OfflineSnapshotError, pick, type Row } from "./offlineSnapshotFields";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
export function salesAndLedgerSnapshot(parsedUrl: URL, parsed: unknown): string | undefined {
  const path = parsedUrl.pathname;
  if (path === OFFLINE_API.salesSummary || path === OFFLINE_API.reports.salesSummary)
    return salesSummarySnapshot(parsed, path);
  if (path === OFFLINE_API.stockInSales) return stockInSalesSnapshot(parsed);
  if (path === OFFLINE_API.salesDetail) return salesDetailSnapshot(parsed, parsedUrl);
  if (/^\/api\/reports\/ledger-vouchers\/\d+\/\d{4}\/(?:[1-9]|1[0-2])$/.test(path)) return ledgerPeriodSnapshot(parsed);
  if (/^\/api\/reports\/ledger-monthly-summary\/\d+$/.test(path)) return ledgerMonthlySnapshot(parsed);
  if (/^\/api\/locations\/\d+\/stock-items\/\d+\/vouchers\/\d{4}\/(?:[1-9]|1[0-2])$/.test(path))
    return locationMovementSnapshot(parsed);
  return undefined;
}

function salesSummarySnapshot(parsed: unknown, path: string): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_SALES_SUMMARY_SHAPE");
  const record = parsed as Row;
  if (!Array.isArray(record.groups)) throw new OfflineSnapshotError("OFFLINE_SALES_SUMMARY_GROUPS");
  return JSON.stringify({
    ...(path === OFFLINE_API.reports.salesSummary
      ? {
          ...pick(record, ["basisVersion", "companyId", "capturedAt", "complete"]),
          scope:
            record.scope && typeof record.scope === "object"
              ? pick(record.scope as Row, [
                  "startDate",
                  "endDate",
                  "grouping",
                  "mergeView",
                  "profitFilter",
                  "search",
                  "locationIds",
                  "stockGroupIds",
                ])
              : null,
        }
      : {}),
    groups: record.groups.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, [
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
          ])
        : value
    ),
    totals:
      record.totals && typeof record.totals === "object"
        ? pick(record.totals as Row, [
            "itemCount",
            "totalQty",
            "totalSales",
            "totalCost",
            "totalConfiguredCost",
            "costProfit",
            "configuredProfit",
          ])
        : null,
  });
}

function stockInSalesSnapshot(parsed: unknown): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_STOCK_IN_SALES_SHAPE");
  const record = parsed as Row;
  if (!Array.isArray(record.rows) || !record.summary || typeof record.summary !== "object")
    throw new OfflineSnapshotError("OFFLINE_STOCK_IN_SALES_ROWS");
  const keys = [
    "openingStockQty",
    "stockInQty",
    "stockOutQty",
    "closingStockQty",
    "closingStockValue",
    "totalSales",
    "costProfit",
  ];
  return JSON.stringify({
    rows: record.rows.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, ["periodKey", "periodStart", "periodEnd", ...keys])
        : value
    ),
    summary: pick(record.summary as Row, keys),
  });
}

function salesDetailSnapshot(parsed: unknown, parsedUrl: URL): string {
  const allowed = new Set([
    "startDate",
    "endDate",
    "locationIds",
    "stockGroupIds",
    "search",
    "stockInPage",
    "stockOutPage",
    "limit",
  ]);
  const limit = Number(parsedUrl.searchParams.get("limit"));
  if (
    parsedUrl.searchParams.has("exportAll") ||
    [...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !isSnapshotRow(parsed)
  )
    throw new OfflineSnapshotError("OFFLINE_SALES_DETAIL_SCOPE");
  const record = parsed as Row;
  const page = (value: unknown, kind: "in" | "out") => {
    if (!value || typeof value !== "object" || !Array.isArray((value as Row).rows))
      throw new OfflineSnapshotError("OFFLINE_SALES_DETAIL_ROWS");
    const p = value as Row;
    if ((p.rows as unknown[]).length > limit) throw new OfflineSnapshotError("OFFLINE_SALES_DETAIL_LIMIT");
    return {
      ...pick(p, ["total", "page", "limit", "totalPages", "truncated"]),
      rows: (p.rows as unknown[])
        .map((row) => {
          if (!row || typeof row !== "object") throw new OfflineSnapshotError("OFFLINE_SALES_DETAIL_ROW");
          return pick(
            row as Row,
            kind === "in"
              ? ["activityDate", "locationName", "stockItemName", "quantity", "totalValue"]
              : ["activityDate", "locationName", "stockItemName", "quantity", "totalSales"]
          );
        })
        .map((row) => (kind === "out" ? { ...row, totalValue: row.totalSales, totalSales: undefined } : row)),
    };
  };
  return JSON.stringify({
    generatedAt: record.generatedAt,
    period: record.period,
    revision: typeof record.revision === "string" ? record.revision : undefined,
    stockIn: page(record.stockIn, "in"),
    stockOut: page(record.stockOut, "out"),
  });
}

function ledgerPeriodSnapshot(parsed: unknown): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_LEDGER_PERIOD_SHAPE");
  const record = parsed as Row;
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
    account:
      record.account && typeof record.account === "object" ? pick(record.account as Row, ["id", "code", "name"]) : null,
    totals: record.totals && typeof record.totals === "object" ? pick(record.totals as Row, ["debit", "credit"]) : null,
  });
}

function ledgerMonthlySnapshot(parsed: unknown): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_LEDGER_MONTHLY_SHAPE");
  const record = parsed as Row;
  if (!Array.isArray(record.months)) throw new OfflineSnapshotError("OFFLINE_LEDGER_MONTHLY_MONTHS");
  return JSON.stringify({
    account:
      record.account && typeof record.account === "object" ? pick(record.account as Row, ["id", "code", "name"]) : null,
    ...pick(record, ["openingBalance"]),
    months: record.months.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, ["month", "monthName", "debit", "credit", "closingBalance"])
        : value
    ),
    grandTotal:
      record.grandTotal && typeof record.grandTotal === "object"
        ? pick(record.grandTotal as Row, ["debit", "credit", "closingBalance"])
        : null,
    dateRange:
      record.dateRange && typeof record.dateRange === "object"
        ? pick(record.dateRange as Row, ["startDate", "endDate"])
        : null,
  });
}

function locationMovementSnapshot(parsed: unknown): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_LOCATION_MOVEMENT_SHAPE");
  const record = parsed as Row;
  if (!Array.isArray(record.transactions)) throw new OfflineSnapshotError("OFFLINE_LOCATION_MOVEMENT_TRANSACTIONS");
  return JSON.stringify({
    stockItem:
      record.stockItem && typeof record.stockItem === "object"
        ? pick(record.stockItem as Row, ["id", "code", "name", "uom"])
        : null,
    location:
      record.location && typeof record.location === "object"
        ? pick(record.location as Row, ["id", "code", "name"])
        : null,
    ...pick(record, ["year", "month", "monthName"]),
    transactions: record.transactions.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, ["date", "vchType", "inwardQty", "outwardQty", "closingQty", "isOpeningBalance"])
        : value
    ),
    totals:
      record.totals && typeof record.totals === "object"
        ? pick(record.totals as Row, ["inwardQty", "outwardQty", "closingQty"])
        : null,
  });
}
