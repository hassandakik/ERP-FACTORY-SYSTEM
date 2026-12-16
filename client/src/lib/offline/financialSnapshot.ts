import { pick, type Row } from "./offlineSnapshotFields";
export function financialSnapshot(parsedUrl: URL, parsed: unknown, activeCompanyId?: number): string | undefined {
  const path = parsedUrl.pathname;
  if (path === "/api/offline-reports/account-balances") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_ACCOUNT_BALANCES_SHAPE");
    const record = parsed as Row;
    if (
      parsedUrl.search ||
      record.basisVersion !== "offline-account-balances-book-v1" ||
      record.companyId !== activeCompanyId ||
      record.complete !== true ||
      !Array.isArray(record.rows) ||
      record.rows.length > 10_000
    )
      throw new Error("OFFLINE_ACCOUNT_BALANCES_ROWS");
    return JSON.stringify({
      basisVersion: record.basisVersion,
      companyId: record.companyId,
      capturedAt: record.capturedAt,
      complete: true,
      rows: record.rows.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("OFFLINE_ACCOUNT_BALANCES_ROW");
        return pick(value as Row, ["accountId", "type", "code", "name", "balance", "balanceSide"]);
      }),
      ...pick(record, ["asOfDate", "allPosted"]),
    });
  }
  if (path === "/api/offline-reports/customer-balances" || path === "/api/offline-reports/supplier-balances") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_PARTY_BALANCES_SHAPE");
    const record = parsed as Row;
    const basisVersion = path.includes("customer-") ? "offline-customer-balances-v1" : "offline-supplier-balances-v1";
    if (
      parsedUrl.search ||
      record.basisVersion !== basisVersion ||
      record.companyId !== activeCompanyId ||
      record.complete !== true ||
      !Array.isArray(record.rows) ||
      record.rows.length > 10_000
    )
      throw new Error("OFFLINE_PARTY_BALANCES_SCOPE");
    return JSON.stringify({
      basisVersion,
      companyId: record.companyId,
      capturedAt: record.capturedAt,
      complete: true,
      rows: record.rows.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("OFFLINE_PARTY_BALANCES_ROW");
        return pick(value as Row, ["id", "code", "legalName", "active", "balance", "balanceSide", "balanceBasis"]);
      }),
    });
  }
  if (path === "/api/offline-reports/voucher-history") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_VOUCHER_HISTORY_SHAPE");
    const record = parsed as Row;
    const scope = record.scope as Row | undefined;
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
      record.basisVersion !== "offline-voucher-history-v1" ||
      record.companyId !== activeCompanyId ||
      record.complete !== true ||
      !scope ||
      scope.startDate !== parsedUrl.searchParams.get("startDate") ||
      scope.endDate !== parsedUrl.searchParams.get("endDate") ||
      !Array.isArray(record.rows) ||
      record.rows.length > 5_000
    )
      throw new Error("OFFLINE_VOUCHER_HISTORY_SCOPE");
    return JSON.stringify({
      basisVersion: record.basisVersion,
      companyId: record.companyId,
      capturedAt: record.capturedAt,
      complete: true,
      scope: pick(scope, ["startDate", "endDate"]),
      rows: record.rows.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("OFFLINE_VOUCHER_HISTORY_ROW");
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
  if (path === "/api/dashboard/sales-report-comparison") {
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
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    )
      throw new Error("OFFLINE_SALES_COMPARISON_SCOPE");
    const record = parsed as Row;
    const responseCodes = Array.isArray(record.companyCodes) ? record.companyCodes.map(String) : [];
    const companies = Array.isArray(record.companies) ? record.companies : [];
    const rows = Array.isArray(record.rows) ? record.rows : [];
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
  if (path === "/api/offline-reports/net-position-summary") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_NET_POSITION_SHAPE");
    const record = parsed as Row;
    if (record.basisVersion !== "net-position-canonical-v3-3868") throw new Error("OFFLINE_NET_POSITION_STALE_BASIS");
    if (record.companyId !== activeCompanyId) throw new Error("OFFLINE_NET_POSITION_COMPANY_SCOPE");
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
  if (path === "/api/reports/net-profit-statement") {
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    )
      throw new Error("OFFLINE_NET_PROFIT_SCOPE");
    const record = parsed as Row;
    if (
      record.basisVersion !== "net-profit-statement-canonical-v1" ||
      record.currency !== "USD" ||
      record.companyId !== activeCompanyId
    )
      throw new Error("OFFLINE_NET_PROFIT_SHAPE");
    const section = (value: unknown) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("OFFLINE_NET_PROFIT_SECTION");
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
  if (path === "/api/supplier-profit-reconciliation/report") {
    const allowed = new Set(["supplierId", "groupId", "startDate", "endDate", "grouping"]);
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) ||
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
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
  return undefined;
}
