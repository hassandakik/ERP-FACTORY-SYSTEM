/** Sanitizers for the offline sales comparison, profit and market reports. */
import {
  hasOtherParams,
  isPlainObject,
  pick,
  pickEach,
  pickObject,
  type Row,
  type SanitizeInput,
} from "./sanitizeOfflineSnapshotShared";

function requestedComparisonCodes(parsedUrl: URL, parsed: unknown): string[] {
  const requestedCodes = (parsedUrl.searchParams.get("companyFilter") ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  if (
    parsedUrl.searchParams.get("offlineScope") !== "exact-v1" ||
    hasOtherParams(parsedUrl, ["startDate", "endDate", "companyFilter", "offlineScope"]) ||
    requestedCodes.length < 2 ||
    new Set(requestedCodes).size !== requestedCodes.length ||
    !isPlainObject(parsed)
  )
    throw new Error("OFFLINE_SALES_COMPARISON_SCOPE");
  return requestedCodes;
}

const belongsTo = (requestedCodes: string[], value: unknown, codeKey: string) =>
  !!value && typeof value === "object" && requestedCodes.includes(String((value as Row)[codeKey]));

type ComparisonParts = { responseCodes: string[]; companies: unknown[]; rows: unknown[] };

function comparisonParts(record: Row): ComparisonParts {
  return {
    responseCodes: Array.isArray(record.companyCodes) ? record.companyCodes.map(String) : [],
    companies: Array.isArray(record.companies) ? record.companies : [],
    rows: Array.isArray(record.rows) ? record.rows : [],
  };
}

function comparisonComplete(
  parsedUrl: URL,
  record: Row,
  requestedCodes: string[],
  { responseCodes, companies, rows }: ComparisonParts
) {
  return (
    record.basisVersion === "sales-comparison-exact-v1" &&
    record.complete === true &&
    JSON.stringify(responseCodes) === JSON.stringify(requestedCodes) &&
    record.startDate === parsedUrl.searchParams.get("startDate") &&
    record.endDate === parsedUrl.searchParams.get("endDate") &&
    companies.length === requestedCodes.length &&
    rows.length <= 10_000 &&
    companies.every((company) => belongsTo(requestedCodes, company, "code")) &&
    rows.every((row) => belongsTo(requestedCodes, row, "companyCode"))
  );
}

export function sanitizeSalesComparison({ parsedUrl, parsed }: SanitizeInput): string {
  const requestedCodes = requestedComparisonCodes(parsedUrl, parsed);
  const record = parsed as Row;
  const parts = comparisonParts(record);
  const { responseCodes, companies, rows } = parts;
  if (!comparisonComplete(parsedUrl, record, requestedCodes, parts))
    throw new Error("OFFLINE_SALES_COMPARISON_INCOMPLETE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyIds: record.companyIds,
    companyCodes: responseCodes,
    companies: companies.map((company) => pick(company as Row, ["id", "code", "name"])),
    startDate: record.startDate,
    endDate: record.endDate,
    capturedAt: record.capturedAt,
    complete: true,
    rows: rows.map((row) =>
      pick(row as Row, [
        "stockItemId",
        "stockItemCode",
        "stockItemName",
        "stockGroupName",
        "quantity",
        "totalSales",
        "costProfit",
        "companyId",
        "companyCode",
        "companyName",
      ])
    ),
  });
}

function netProfitSection(value: unknown) {
  if (!isPlainObject(value)) throw new Error("OFFLINE_NET_PROFIT_SECTION");
  const source = value as Row;
  return {
    total: source.total,
    count: source.count,
    accounts: Array.isArray(source.accounts)
      ? pickEach(source.accounts, ["id", "code", "name", "debit", "credit", "balance"])
      : undefined,
  };
}

function netProfitPanes(record: Row) {
  const left = record.leftPane as Row;
  const right = record.rightPane as Row;
  return {
    leftPane: {
      openingStock: pick(left.openingStock as Row, ["value"]),
      purchaseAccounts: netProfitSection(left.purchaseAccounts),
      directExpenses: netProfitSection(left.directExpenses),
      tradingTotal: left.tradingTotal,
      grossProfit: left.grossProfit,
      indirectExpenses: netProfitSection(left.indirectExpenses),
      netProfit: left.netProfit,
    },
    rightPane: {
      salesAccounts: netProfitSection(right.salesAccounts),
      directIncomes: netProfitSection(right.directIncomes),
      closingStock: pick(right.closingStock as Row, ["value"]),
      tradingTotal: right.tradingTotal,
      grossProfitBf: right.grossProfitBf,
      indirectIncomes: netProfitSection(right.indirectIncomes),
      total: right.total,
    },
  };
}

export function sanitizeNetProfitStatement({ parsedUrl, parsed, activeCompanyId }: SanitizeInput): string {
  if (hasOtherParams(parsedUrl, ["startDate", "endDate"]) || !isPlainObject(parsed))
    throw new Error("OFFLINE_NET_PROFIT_SCOPE");
  const record = parsed as Row;
  if (
    record.basisVersion !== "net-profit-statement-canonical-v1" ||
    record.currency !== "USD" ||
    record.companyId !== activeCompanyId
  )
    throw new Error("OFFLINE_NET_PROFIT_SHAPE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    currency: record.currency,
    startDate: record.startDate,
    endDate: record.endDate,
    capturedAt: record.capturedAt,
    netPosition: record.netPosition,
    ...netProfitPanes(record),
  });
}

const SUPPLIER_PROFIT_ITEM_KEYS = [
  "id",
  "code",
  "name",
  "group",
  "soldQty",
  "revenue",
  "cogs",
  "salesReportProfit",
  "stockQty",
  "currentStockValue",
  "supplierCount",
  "gap",
];

export function sanitizeSupplierProfit({ parsedUrl, parsed, activeCompanyId }: SanitizeInput): string {
  if (
    hasOtherParams(parsedUrl, ["supplierId", "groupId", "startDate", "endDate", "grouping"]) ||
    !isPlainObject(parsed)
  )
    throw new Error("OFFLINE_SUPPLIER_PROFIT_SCOPE");
  const record = parsed as Row;
  if (
    record.basisVersion !== "supplier-profit-reconciliation-v1" ||
    record.companyId !== activeCompanyId ||
    record.complete !== true ||
    record.detailsTruncated === true ||
    record.itemsTruncated === true
  )
    throw new Error("OFFLINE_SUPPLIER_PROFIT_INCOMPLETE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    supplier: pickObject(record.supplier, ["id", "name"]),
    groupId: record.groupId,
    dateRange: record.dateRange,
    grouping: record.grouping,
    totals: record.totals,
    periods: record.periods,
    items: Array.isArray(record.items) ? pickEach(record.items, SUPPLIER_PROFIT_ITEM_KEYS) : [],
    warnings: record.warnings,
  });
}

const ITEM_MARKET_METRICS = ["itemCount", "importedQty", "soldQty", "revenue", "profit", "marginPct"];
const ITEM_MARKET_ROW_KEYS = [
  "companyId",
  "companyCode",
  "companyName",
  "code",
  "name",
  "stockGroupName",
  "importCount",
  "importedQty",
  "soldQty",
  "revenue",
  "profit",
  "avgSellingPrice",
  "profitPerUnit",
  "marginPct",
  "marketStatus",
];

function itemMarketRecord({ parsedUrl, parsed, activeCompanyId }: SanitizeInput): Row {
  const companyValues = parsedUrl.searchParams.getAll("companyIds");
  if (
    !Number.isSafeInteger(activeCompanyId) ||
    companyValues.length !== 1 ||
    companyValues[0] !== String(activeCompanyId)
  )
    throw new Error("OFFLINE_ITEM_MARKET_COMPANY_SCOPE");
  if (
    hasOtherParams(parsedUrl, ["startDate", "endDate", "search", "stockGroupNames", "companyIds"]) ||
    !isPlainObject(parsed)
  )
    throw new Error("OFFLINE_ITEM_MARKET_SHAPE");
  const record = parsed as Row;
  if (
    !Array.isArray(record.rows) ||
    !Array.isArray(record.companySummaries) ||
    !record.summary ||
    typeof record.summary !== "object"
  )
    throw new Error("OFFLINE_ITEM_MARKET_ROWS");
  return record;
}

export function sanitizeItemMarketAnalysis(input: SanitizeInput): string {
  const record = itemMarketRecord(input);
  const rows = record.rows as unknown[];
  const companySummaries = record.companySummaries as unknown[];
  const scoped = (value: unknown) =>
    !!value && typeof value === "object" && (value as Row).companyId === input.activeCompanyId;
  if (!rows.every(scoped) || !companySummaries.every(scoped)) throw new Error("OFFLINE_ITEM_MARKET_RESPONSE_SCOPE");
  return JSON.stringify({
    rows: rows.map((value) => pick(value as Row, ITEM_MARKET_ROW_KEYS)),
    companySummaries: companySummaries.map((value) =>
      pick(value as Row, ["companyId", "companyCode", "companyName", ...ITEM_MARKET_METRICS])
    ),
    summary: pick(record.summary as Row, ITEM_MARKET_METRICS),
  });
}
