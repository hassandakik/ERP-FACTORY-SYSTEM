import { isSnapshotRow, matchesSnapshotBasis, OfflineSnapshotError, pick, type Row } from "./offlineSnapshotFields";
import { salesComparisonSnapshot } from "./salesComparisonSnapshot";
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
