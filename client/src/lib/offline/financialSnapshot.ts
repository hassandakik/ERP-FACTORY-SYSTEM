import { isSnapshotRow, matchesSnapshotBasis, OfflineSnapshotError, pick, type Row } from "./offlineSnapshotFields";
export function financialSnapshot(parsedUrl: URL, parsed: unknown, activeCompanyId?: number): string | undefined {
  const path = parsedUrl.pathname;
  if (path === "/api/offline-reports/account-balances")
    return accountBalancesSnapshot(parsed, parsedUrl, activeCompanyId);
  if (path === "/api/offline-reports/customer-balances" || path === "/api/offline-reports/supplier-balances")
    return partyBalancesSnapshot(parsed, parsedUrl, path, activeCompanyId);
  if (path === "/api/offline-reports/voucher-history")
    return voucherHistorySnapshot(parsed, parsedUrl, activeCompanyId);
  if (path === "/api/dashboard/sales-report-comparison") return salesComparisonSnapshot(parsed, parsedUrl);
  if (path === "/api/offline-reports/net-position-summary") return netPositionSnapshot(parsed, activeCompanyId);
  if (path === "/api/reports/net-profit-statement") return netProfitSnapshot(parsed, parsedUrl, activeCompanyId);
  if (path === "/api/supplier-profit-reconciliation/report")
    return supplierProfitSnapshot(parsed, parsedUrl, activeCompanyId);
  return undefined;
}

function accountBalancesSnapshot(parsed: unknown, parsedUrl: URL, activeCompanyId: number | undefined): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_ACCOUNT_BALANCES_SHAPE");
  const record = parsed as Row;
  if (
    parsedUrl.search ||
    !matchesSnapshotBasis(record, "offline-account-balances-book-v1", activeCompanyId) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 10_000
  )
    throw new OfflineSnapshotError("OFFLINE_ACCOUNT_BALANCES_ROWS");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    rows: record.rows.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new OfflineSnapshotError("OFFLINE_ACCOUNT_BALANCES_ROW");
      return pick(value as Row, ["accountId", "type", "code", "name", "balance", "balanceSide"]);
    }),
    ...pick(record, ["asOfDate", "allPosted"]),
  });
}

function partyBalancesSnapshot(
  parsed: unknown,
  parsedUrl: URL,
  path: string,
  activeCompanyId: number | undefined
): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_PARTY_BALANCES_SHAPE");
  const record = parsed as Row;
  const basisVersion = path.includes("customer-") ? "offline-customer-balances-v1" : "offline-supplier-balances-v1";
  if (
    parsedUrl.search ||
    !matchesSnapshotBasis(record, basisVersion, activeCompanyId) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 10_000
  )
    throw new OfflineSnapshotError("OFFLINE_PARTY_BALANCES_SCOPE");
  return JSON.stringify({
    basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    rows: record.rows.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new OfflineSnapshotError("OFFLINE_PARTY_BALANCES_ROW");
      return pick(value as Row, ["id", "code", "legalName", "active", "balance", "balanceSide", "balanceBasis"]);
    }),
  });
}

function voucherHistorySnapshot(parsed: unknown, parsedUrl: URL, activeCompanyId: number | undefined): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_VOUCHER_HISTORY_SHAPE");
  const record = parsed as Row;
  const scope = record.scope as Row | undefined;
  if (
    [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
    !matchesSnapshotBasis(record, "offline-voucher-history-v1", activeCompanyId) ||
    !scope ||
    scope.startDate !== parsedUrl.searchParams.get("startDate") ||
    scope.endDate !== parsedUrl.searchParams.get("endDate") ||
    !Array.isArray(record.rows) ||
    record.rows.length > 5_000
  )
    throw new OfflineSnapshotError("OFFLINE_VOUCHER_HISTORY_SCOPE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    scope: pick(scope, ["startDate", "endDate"]),
    rows: record.rows.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new OfflineSnapshotError("OFFLINE_VOUCHER_HISTORY_ROW");
      return pick(value as Row, [
        "id",
        "voucherNumber",
        "voucherType",
        "voucherDate",
        "optional",
        "totalAmount",
        "currency",
        "locationName",
        "createdAt",
      ]);
    }),
  });
}

function salesComparisonSnapshot(parsed: unknown, parsedUrl: URL): string {
  const { record, requestedCodes } = comparisonRequest(parsed, parsedUrl);
  const responseCodes = Array.isArray(record.companyCodes) ? record.companyCodes.map(String) : [];
  const companies = Array.isArray(record.companies) ? record.companies : [];
  const rows = Array.isArray(record.rows) ? record.rows : [];
  verifyComparisonResponse(record, parsedUrl, requestedCodes, { responseCodes, companies, rows });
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

function netPositionSnapshot(parsed: unknown, activeCompanyId: number | undefined): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_NET_POSITION_SHAPE");
  const record = parsed as Row;
  if (record.basisVersion !== "net-position-canonical-v3-3868")
    throw new OfflineSnapshotError("OFFLINE_NET_POSITION_STALE_BASIS");
  if (record.companyId !== activeCompanyId) throw new OfflineSnapshotError("OFFLINE_NET_POSITION_COMPANY_SCOPE");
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

function netProfitSnapshot(parsed: unknown, parsedUrl: URL, activeCompanyId: number | undefined): string {
  if (
    [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
    !isSnapshotRow(parsed)
  )
    throw new OfflineSnapshotError("OFFLINE_NET_PROFIT_SCOPE");
  const record = parsed as Row;
  if (
    record.basisVersion !== "net-profit-statement-canonical-v1" ||
    record.currency !== "USD" ||
    record.companyId !== activeCompanyId
  )
    throw new OfflineSnapshotError("OFFLINE_NET_PROFIT_SHAPE");
  const section = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new OfflineSnapshotError("OFFLINE_NET_PROFIT_SECTION");
    const source = value as Row;
    return {
      total: source.total,
      count: source.count,
      accounts: Array.isArray(source.accounts)
        ? source.accounts.map((account) =>
            account && typeof account === "object"
              ? pick(account as Row, ["id", "code", "name", "debit", "credit", "balance"])
              : account
          )
        : undefined,
    };
  };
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
      purchaseAccounts: section(left.purchaseAccounts),
      directExpenses: section(left.directExpenses),
      tradingTotal: left.tradingTotal,
      grossProfit: left.grossProfit,
      indirectExpenses: section(left.indirectExpenses),
      netProfit: left.netProfit,
    },
    rightPane: {
      salesAccounts: section(right.salesAccounts),
      directIncomes: section(right.directIncomes),
      closingStock: pick(right.closingStock as Row, ["value"]),
      tradingTotal: right.tradingTotal,
      grossProfitBf: right.grossProfitBf,
      indirectIncomes: section(right.indirectIncomes),
      total: right.total,
    },
  });
}

function supplierProfitSnapshot(parsed: unknown, parsedUrl: URL, activeCompanyId: number | undefined): string {
  const allowed = new Set(["supplierId", "groupId", "startDate", "endDate", "grouping"]);
  if ([...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) || !isSnapshotRow(parsed))
    throw new OfflineSnapshotError("OFFLINE_SUPPLIER_PROFIT_SCOPE");
  const record = parsed as Row;
  if (
    !matchesSnapshotBasis(record, "supplier-profit-reconciliation-v1", activeCompanyId) ||
    record.detailsTruncated === true ||
    record.itemsTruncated === true
  )
    throw new OfflineSnapshotError("OFFLINE_SUPPLIER_PROFIT_INCOMPLETE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    supplier:
      record.supplier && typeof record.supplier === "object" ? pick(record.supplier as Row, ["id", "name"]) : null,
    groupId: record.groupId,
    dateRange: record.dateRange,
    grouping: record.grouping,
    totals: record.totals,
    periods: record.periods,
    items: Array.isArray(record.items)
      ? record.items.map((item) =>
          item && typeof item === "object"
            ? pick(item as Row, [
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
              ])
            : item
        )
      : [],
    warnings: record.warnings,
  });
}

function comparisonRequest(parsed: unknown, parsedUrl: URL) {
  const allowed = new Set(["startDate", "endDate", "companyFilter", "offlineScope"]);
  const requestedCodes = (parsedUrl.searchParams.get("companyFilter") ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  if (
    parsedUrl.searchParams.get("offlineScope") !== "exact-v1" ||
    [...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) ||
    requestedCodes.length < 2 ||
    new Set(requestedCodes).size !== requestedCodes.length ||
    !isSnapshotRow(parsed)
  )
    throw new OfflineSnapshotError("OFFLINE_SALES_COMPARISON_SCOPE");
  return { record: parsed as Row, requestedCodes };
}
function verifyComparisonResponse(
  record: Row,
  parsedUrl: URL,
  requestedCodes: string[],
  { responseCodes, companies, rows }: { responseCodes: string[]; companies: unknown[]; rows: unknown[] }
) {
  if (
    record.basisVersion !== "sales-comparison-exact-v1" ||
    record.complete !== true ||
    JSON.stringify(responseCodes) !== JSON.stringify(requestedCodes) ||
    record.startDate !== parsedUrl.searchParams.get("startDate") ||
    record.endDate !== parsedUrl.searchParams.get("endDate") ||
    companies.length !== requestedCodes.length ||
    rows.length > 10_000 ||
    companies.some(
      (company) => !company || typeof company !== "object" || !requestedCodes.includes(String((company as Row).code))
    ) ||
    rows.some((row) => !row || typeof row !== "object" || !requestedCodes.includes(String((row as Row).companyCode)))
  )
    throw new OfflineSnapshotError("OFFLINE_SALES_COMPARISON_INCOMPLETE");
}
