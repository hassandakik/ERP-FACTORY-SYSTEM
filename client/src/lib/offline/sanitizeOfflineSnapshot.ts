type Row = Record<string, unknown>;
const pick = (row: Row, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));

/** Minimize sensitive business data before it is encrypted and persisted. */
export function sanitizeOfflineSnapshotBody(url: string, body: string, activeCompanyId?: number): string {
  const parsedUrl = new URL(url, "https://offline.invalid");
  const path = parsedUrl.pathname;
  const parsed: unknown = JSON.parse(body);
  if (path === "/api/offline-reports/account-balances") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_ACCOUNT_BALANCES_SHAPE");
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
    if (parsedUrl.search || record.basisVersion !== basisVersion || record.companyId !== activeCompanyId || record.complete !== true || !Array.isArray(record.rows) || record.rows.length > 10_000)
      throw new Error("OFFLINE_PARTY_BALANCES_SCOPE");
    return JSON.stringify({
      basisVersion,
      companyId: record.companyId,
      capturedAt: record.capturedAt,
      complete: true,
      rows: record.rows.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("OFFLINE_PARTY_BALANCES_ROW");
        return pick(value as Row, ["id", "code", "legalName", "active", "balance", "balanceSide", "balanceBasis"]);
      }),
    });
  }
  if (path === "/api/offline-reports/voucher-history") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_VOUCHER_HISTORY_SHAPE");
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
    ) throw new Error("OFFLINE_VOUCHER_HISTORY_SCOPE");
    return JSON.stringify({
      basisVersion: record.basisVersion,
      companyId: record.companyId,
      capturedAt: record.capturedAt,
      complete: true,
      scope: pick(scope, ["startDate", "endDate"]),
      rows: record.rows.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("OFFLINE_VOUCHER_HISTORY_ROW");
        return pick(value as Row, ["id", "voucherNumber", "voucherType", "voucherDate", "optional", "totalAmount", "currency", "locationName", "createdAt"]);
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
  if (path === "/api/offline-reports/combined-inventory") {
    if (parsedUrl.search || !parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_COMBINED_INVENTORY_SCOPE");
    const record = parsed as Row;
    if (
      record.basisVersion !== "combined-inventory-atomic-v1" ||
      record.companyId !== activeCompanyId ||
      record.complete !== true ||
      !Array.isArray(record.locationIds) ||
      !Array.isArray(record.rows) ||
      record.rows.length > 5_000
    )
      throw new Error("OFFLINE_COMBINED_INVENTORY_SHAPE");
    return JSON.stringify({
      basisVersion: record.basisVersion,
      companyId: record.companyId,
      locationIds: record.locationIds,
      capturedAt: record.capturedAt,
      complete: true,
      rows: record.rows.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, [
              "stockItemId",
              "stockItemCode",
              "stockItemName",
              "stockGroupId",
              "stockGroupName",
              "inHandQty",
              "otwQty",
              "totalQty",
            ])
          : value
      ),
    });
  }
  if (path === "/api/stock-transfers/list") {
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
      !Array.isArray(parsed)
    )
      throw new Error("OFFLINE_STOCK_TRANSFER_HISTORY_SCOPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, [
              "voucherNumber",
              "voucherDate",
              "inventoryApplied",
              "sourceLocationName",
              "destinationLocationName",
              "itemCount",
              "stockItemNames",
              "createdAt",
            ])
          : value
      )
    );
  }
  if (path === "/api/reports/item-market-analysis") {
    const companyValues = parsedUrl.searchParams.getAll("companyIds");
    if (
      !Number.isSafeInteger(activeCompanyId) ||
      companyValues.length !== 1 ||
      companyValues[0] !== String(activeCompanyId)
    )
      throw new Error("OFFLINE_ITEM_MARKET_COMPANY_SCOPE");
    const allowed = new Set(["startDate", "endDate", "search", "stockGroupNames", "companyIds"]);
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) ||
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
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
    const scoped = (value: unknown) =>
      value && typeof value === "object" && (value as Row).companyId === activeCompanyId;
    if (!record.rows.every(scoped) || !record.companySummaries.every(scoped))
      throw new Error("OFFLINE_ITEM_MARKET_RESPONSE_SCOPE");
    const metrics = ["itemCount", "importedQty", "soldQty", "revenue", "profit", "marginPct"];
    return JSON.stringify({
      rows: record.rows.map((value) =>
        pick(value as Row, [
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
        ])
      ),
      companySummaries: record.companySummaries.map((value) =>
        pick(value as Row, ["companyId", "companyCode", "companyName", ...metrics])
      ),
      summary: pick(record.summary as Row, metrics),
    });
  }
  if (path === "/api/offload-item-search") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_OFFLOAD_SEARCH_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, ["itemName", "quantity", "rate", "lineTotal", "containerNumber", "offloadDate"])
          : value
      )
    );
  }
  if (path === "/api/pos/customers") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_POS_CUSTOMERS_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object" ? pick(value as Row, ["id", "legalName", "balance", "balanceSide"]) : value
      )
    );
  }
  if (path === "/api/pos/price-list") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_POS_PRICE_LIST_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, ["stockItemId", "code", "name", "stockGroupName", "sellingPrice", "quantity"])
          : value
      )
    );
  }
  if (path === "/api/vouchers") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_POS_DAYBOOK_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, [
              "voucherType",
              "voucherDate",
              "optional",
              "totalAmount",
              "currency",
              "nativeZmwTotal",
              "locationId",
              "locationName",
              "createdAt",
            ])
          : value
      )
    );
  }
  if (path === "/api/reports/opening-stock-summary") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_OPENING_STOCK_SUMMARY_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.stockGroups)) throw new Error("OFFLINE_OPENING_STOCK_GROUPS");
    const offlineScope = record.offlineScope as Row | null;
    if (offlineScope && (
      offlineScope.basisVersion !== "opening-stock-atomic-v1" || offlineScope.companyId !== activeCompanyId ||
      offlineScope.complete !== true || typeof offlineScope.revision !== "string" || !offlineScope.revision ||
      !Array.isArray(offlineScope.locationIds)
    )) throw new Error("OFFLINE_OPENING_STOCK_SCOPE");
    return JSON.stringify({
      stockGroups: record.stockGroups.map((value) =>
        value && typeof value === "object"
          ? {
              ...pick(value as Row, ["id", "code", "name", "itemCount"]),
              opening:
                (value as Row).opening && typeof (value as Row).opening === "object"
                  ? pick((value as Row).opening as Row, ["quantity"])
                  : null,
              closing:
                (value as Row).closing && typeof (value as Row).closing === "object"
                  ? pick((value as Row).closing as Row, ["quantity"])
                  : null,
            }
          : value
      ),
      filters:
        record.filters && typeof record.filters === "object" ? pick(record.filters as Row, ["locationId"]) : null,
      ...(offlineScope ? { offlineScope: pick(offlineScope, ["basisVersion", "companyId", "locationIds", "capturedAt", "revision", "complete"]) } : {}),
    });
  }
  if (/^\/api\/reports\/opening-stock-summary\/\d+\/items$/.test(path)) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_OPENING_STOCK_DETAIL_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.items)) throw new Error("OFFLINE_OPENING_STOCK_ITEMS");
    const offlineScope = record.offlineScope as Row | null;
    if (offlineScope && (
      offlineScope.basisVersion !== "opening-stock-atomic-v1" || offlineScope.companyId !== activeCompanyId ||
      offlineScope.complete !== true || typeof offlineScope.revision !== "string" || !offlineScope.revision ||
      !Array.isArray(offlineScope.locationIds)
    )) throw new Error("OFFLINE_OPENING_STOCK_SCOPE");
    return JSON.stringify({
      stockGroup:
        record.stockGroup && typeof record.stockGroup === "object"
          ? pick(record.stockGroup as Row, ["id", "code", "name"])
          : null,
      items: record.items.map((value) =>
        value && typeof value === "object"
          ? {
              ...pick(value as Row, ["id", "code", "name", "uom"]),
              opening:
                (value as Row).opening && typeof (value as Row).opening === "object"
                  ? pick((value as Row).opening as Row, ["quantity"])
                  : null,
              closing:
                (value as Row).closing && typeof (value as Row).closing === "object"
                  ? pick((value as Row).closing as Row, ["quantity"])
                  : null,
            }
          : value
      ),
      ...(offlineScope ? { offlineScope: pick(offlineScope, ["basisVersion", "companyId", "locationIds", "capturedAt", "revision", "complete"]) } : {}),
    });
  }
  if (path === "/api/sales-report/summary" || path === "/api/offline-reports/sales-summary") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_SALES_SUMMARY_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.groups)) throw new Error("OFFLINE_SALES_SUMMARY_GROUPS");
    return JSON.stringify({
      ...(path === "/api/offline-reports/sales-summary" ? {
        ...pick(record, ["basisVersion", "companyId", "capturedAt", "complete"]),
        scope: record.scope && typeof record.scope === "object"
          ? pick(record.scope as Row, ["startDate", "endDate", "grouping", "mergeView", "profitFilter", "search", "locationIds", "stockGroupIds"])
          : null,
      } : {}),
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
  if (path === "/api/reports/stock-in-sales") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_STOCK_IN_SALES_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.rows) || !record.summary || typeof record.summary !== "object")
      throw new Error("OFFLINE_STOCK_IN_SALES_ROWS");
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
  if (path === "/api/reports/stock-in-sales/detail") {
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
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    )
      throw new Error("OFFLINE_SALES_DETAIL_SCOPE");
    const record = parsed as Row;
    const page = (value: unknown, kind: "in" | "out") => {
      if (!value || typeof value !== "object" || !Array.isArray((value as Row).rows))
        throw new Error("OFFLINE_SALES_DETAIL_ROWS");
      const p = value as Row;
      if ((p.rows as unknown[]).length > limit) throw new Error("OFFLINE_SALES_DETAIL_LIMIT");
      return {
        ...pick(p, ["total", "page", "limit", "totalPages", "truncated"]),
        rows: (p.rows as unknown[])
          .map((row) => {
            if (!row || typeof row !== "object") throw new Error("OFFLINE_SALES_DETAIL_ROW");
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
  if (/^\/api\/reports\/ledger-vouchers\/\d+\/\d{4}\/(?:[1-9]|1[0-2])$/.test(path)) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_LEDGER_PERIOD_SHAPE");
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
        record.account && typeof record.account === "object"
          ? pick(record.account as Row, ["id", "code", "name"])
          : null,
      totals:
        record.totals && typeof record.totals === "object" ? pick(record.totals as Row, ["debit", "credit"]) : null,
    });
  }
  if (/^\/api\/reports\/ledger-monthly-summary\/\d+$/.test(path)) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OFFLINE_LEDGER_MONTHLY_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.months)) throw new Error("OFFLINE_LEDGER_MONTHLY_MONTHS");
    return JSON.stringify({
      account:
        record.account && typeof record.account === "object"
          ? pick(record.account as Row, ["id", "code", "name"])
          : null,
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
  if (/^\/api\/locations\/\d+\/stock-items\/\d+\/vouchers\/\d{4}\/(?:[1-9]|1[0-2])$/.test(path)) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_LOCATION_MOVEMENT_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.transactions)) throw new Error("OFFLINE_LOCATION_MOVEMENT_TRANSACTIONS");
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
  const source = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Row).data)
      ? (parsed as Row).data
      : null;
  if (!source) return body;
  const keys =
    path === "/api/inventory"
      ? [
          "inventoryId",
          "locationId",
          "locationName",
          "stockItemId",
          "stockItemCode",
          "stockItemName",
          "stockItemUom",
          "quantity",
          "stockGroupId",
          "stockGroupName",
          "categoryName",
        ]
      : path === "/api/locations"
        ? ["id", "code", "name", "city", "state", "country"]
        : path === "/api/ledger-accounts"
          ? ["id", "code", "name", "active"]
          : path === "/api/suppliers" || path === "/api/customers"
            ? ["id", "code", "legalName", "active"]
            : path === "/api/containers/active"
              ? ["id", "containerNumber", "status", "importDate", "eta", "itemName"]
              : null;
  if (!keys) return body;
  const data = source.map((value) => (value && typeof value === "object" ? pick(value as Row, keys) : value));
  if (Array.isArray(parsed)) return JSON.stringify(data);
  const record = parsed as Row;
  return JSON.stringify({
    ...record,
    data,
    total: path === "/api/inventory" && Number.isSafeInteger(record.total) ? record.total : data.length,
    page: path === "/api/inventory" && Number.isSafeInteger(record.page) ? record.page : 1,
    pageSize: path === "/api/inventory" && Number.isSafeInteger(record.pageSize) ? record.pageSize : data.length,
    totalPages: path === "/api/inventory" && Number.isSafeInteger(record.totalPages) ? record.totalPages : 1,
  });
}
