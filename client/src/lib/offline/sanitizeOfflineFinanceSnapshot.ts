import { offlineError } from "./offlineError";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import {
  arrayField,
  hasUnexpectedParams,
  isCompleteCapture,
  isPlainObject,
  matchesRequestedDates,
  pick,
  pickEach,
  pickEachObject,
  pickObject,
  requirePlainObject,
  type Row,
  type SnapshotSanitizeInput,
  type SnapshotSanitizer,
} from "./offlineSnapshotSanitizeShared";

const DATE_PARAMS = ["startDate", "endDate"];

function sanitizeAccountBalances({ parsedUrl, parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_ACCOUNT_BALANCES_SHAPE");
  if (
    parsedUrl.search ||
    !isCompleteCapture(record, "offline-account-balances-book-v1", activeCompanyId) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 10_000
  )
    throw offlineError("OFFLINE_ACCOUNT_BALANCES_ROWS");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    rows: pickEachObject(
      record.rows,
      ["accountId", "type", "code", "name", "balance", "balanceSide"],
      "OFFLINE_ACCOUNT_BALANCES_ROW"
    ),
    ...pick(record, ["asOfDate", "allPosted"]),
  });
}

function sanitizePartyBalances({ parsedUrl, path, parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_PARTY_BALANCES_SHAPE");
  const basisVersion = path.includes("customer-") ? "offline-customer-balances-v1" : "offline-supplier-balances-v1";
  if (
    parsedUrl.search ||
    !isCompleteCapture(record, basisVersion, activeCompanyId) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 10_000
  )
    throw offlineError("OFFLINE_PARTY_BALANCES_SCOPE");
  return JSON.stringify({
    basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    rows: pickEachObject(
      record.rows,
      ["id", "code", "legalName", "active", "balance", "balanceSide", "balanceBasis"],
      "OFFLINE_PARTY_BALANCES_ROW"
    ),
  });
}

function sanitizeVoucherHistory({ parsedUrl, parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_VOUCHER_HISTORY_SHAPE");
  const scope = record.scope as Row | undefined;
  if (
    hasUnexpectedParams(parsedUrl, DATE_PARAMS) ||
    !isCompleteCapture(record, "offline-voucher-history-v1", activeCompanyId) ||
    !scope ||
    !matchesRequestedDates(scope, parsedUrl) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 5_000
  )
    throw offlineError("OFFLINE_VOUCHER_HISTORY_SCOPE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    scope: pick(scope, DATE_PARAMS),
    rows: pickEachObject(
      record.rows,
      [
        "id",
        "voucherNumber",
        "voucherType",
        "voucherDate",
        "optional",
        "totalAmount",
        "currency",
        "locationName",
        "createdAt",
      ],
      "OFFLINE_VOUCHER_HISTORY_ROW"
    ),
  });
}

const SALES_COMPARISON_PARAMS = ["startDate", "endDate", "companyFilter", "offlineScope"];
const SALES_COMPARISON_ROW_FIELDS = [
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
];

function requestedCompanyCodes(parsedUrl: URL): string[] {
  return (parsedUrl.searchParams.get("companyFilter") ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

const allInCompanies = (values: unknown[], key: string, codes: string[]) =>
  values.every((value) => !!value && typeof value === "object" && codes.includes(String((value as Row)[key])));

/** The exact multi-company capture for the requested companies and dates. */
function readSalesComparison(record: Row, parsedUrl: URL, requestedCodes: string[]) {
  const responseCodes = arrayField(record, "companyCodes").map(String);
  const companies = arrayField(record, "companies");
  const rows = arrayField(record, "rows");
  if (
    record.basisVersion !== "sales-comparison-exact-v1" ||
    record.complete !== true ||
    JSON.stringify(responseCodes) !== JSON.stringify(requestedCodes) ||
    !matchesRequestedDates(record, parsedUrl) ||
    companies.length !== requestedCodes.length ||
    rows.length > 10_000 ||
    !allInCompanies(companies, "code", requestedCodes) ||
    !allInCompanies(rows, "companyCode", requestedCodes)
  )
    throw offlineError("OFFLINE_SALES_COMPARISON_INCOMPLETE");
  return { responseCodes, companies, rows };
}

function sanitizeSalesComparison({ parsedUrl, parsed }: SnapshotSanitizeInput): string {
  const requestedCodes = requestedCompanyCodes(parsedUrl);
  if (
    parsedUrl.searchParams.get("offlineScope") !== "exact-v1" ||
    hasUnexpectedParams(parsedUrl, SALES_COMPARISON_PARAMS) ||
    requestedCodes.length < 2 ||
    new Set(requestedCodes).size !== requestedCodes.length ||
    !isPlainObject(parsed)
  )
    throw offlineError("OFFLINE_SALES_COMPARISON_SCOPE");
  const record = parsed;
  const { responseCodes, companies, rows } = readSalesComparison(record, parsedUrl, requestedCodes);
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyIds: record.companyIds,
    companyCodes: responseCodes,
    companies: companies.map((company) => pick(company as Row, ["id", "code", "name"])),
    startDate: record.startDate,
    endDate: record.endDate,
    capturedAt: record.capturedAt,
    complete: true,
    rows: rows.map((row) => pick(row as Row, SALES_COMPARISON_ROW_FIELDS)),
  });
}

function sanitizeNetPosition({ parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_NET_POSITION_SHAPE");
  if (record.basisVersion !== "net-position-canonical-v3-3868") throw offlineError("OFFLINE_NET_POSITION_STALE_BASIS");
  if (record.companyId !== activeCompanyId) throw offlineError("OFFLINE_NET_POSITION_COMPANY_SCOPE");
  return JSON.stringify(
    pick(record, [
      "basisVersion",
      "companyId",
      "currency",
      "asOf",
      "forUsTotal",
      "onUsTotal",
      "netPosition",
      "netPositionLabel",
      "capturedAt",
    ])
  );
}

function netProfitSection(value: unknown) {
  if (!isPlainObject(value)) throw offlineError("OFFLINE_NET_PROFIT_SECTION");
  return {
    total: value.total,
    count: value.count,
    accounts: Array.isArray(value.accounts)
      ? pickEach(value.accounts, ["id", "code", "name", "debit", "credit", "balance"])
      : undefined,
  };
}

function sanitizeNetProfit({ parsedUrl, parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  if (hasUnexpectedParams(parsedUrl, DATE_PARAMS) || !isPlainObject(parsed))
    throw offlineError("OFFLINE_NET_PROFIT_SCOPE");
  const record = parsed;
  if (
    record.basisVersion !== "net-profit-statement-canonical-v1" ||
    record.currency !== "USD" ||
    record.companyId !== activeCompanyId
  )
    throw offlineError("OFFLINE_NET_PROFIT_SHAPE");
  const left = record.leftPane as Row;
  const right = record.rightPane as Row;
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    currency: record.currency,
    startDate: record.startDate,
    endDate: record.endDate,
    capturedAt: record.capturedAt,
    netPosition: record.netPosition,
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
  });
}

const SUPPLIER_PROFIT_PARAMS = ["supplierId", "groupId", "startDate", "endDate", "grouping"];
const SUPPLIER_PROFIT_ITEM_FIELDS = [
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

function sanitizeSupplierProfit({ parsedUrl, parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  if (hasUnexpectedParams(parsedUrl, SUPPLIER_PROFIT_PARAMS) || !isPlainObject(parsed))
    throw offlineError("OFFLINE_SUPPLIER_PROFIT_SCOPE");
  const record = parsed;
  if (
    !isCompleteCapture(record, "supplier-profit-reconciliation-v1", activeCompanyId) ||
    record.detailsTruncated === true ||
    record.itemsTruncated === true
  )
    throw offlineError("OFFLINE_SUPPLIER_PROFIT_INCOMPLETE");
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
    items: Array.isArray(record.items) ? pickEach(record.items, SUPPLIER_PROFIT_ITEM_FIELDS) : [],
    warnings: record.warnings,
  });
}

/** Balance, voucher-history, comparison and profit report sanitizers, by exact path. */
export const financeSnapshotSanitizers: ReadonlyArray<readonly [string, SnapshotSanitizer]> = [
  [OFFLINE_API.reports.accountBalances, sanitizeAccountBalances],
  [OFFLINE_API.reports.customerBalances, sanitizePartyBalances],
  [OFFLINE_API.reports.supplierBalances, sanitizePartyBalances],
  [OFFLINE_API.reports.voucherHistory, sanitizeVoucherHistory],
  [OFFLINE_API.salesComparison, sanitizeSalesComparison],
  [OFFLINE_API.reports.netPositionSummary, sanitizeNetPosition],
  [OFFLINE_API.netProfitStatement, sanitizeNetProfit],
  [OFFLINE_API.supplierProfit, sanitizeSupplierProfit],
];
