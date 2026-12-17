import type { Spec } from "./offlineCaptureSpecs";
import { offlineError } from "./offlineError";

export function assertCompleteCapture(value: unknown, spec: Spec, response: Response, companyId: number) {
  if (spec.shape === "combined") {
    const record = value as Record<string, unknown>;
    if (
      !record ||
      record.basisVersion !== "combined-inventory-atomic-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt)) ||
      !Array.isArray(record.locationIds) ||
      !record.locationIds.every((id) => Number.isSafeInteger(id) && Number(id) > 0) ||
      !Array.isArray(record.rows) ||
      record.rows.length > spec.maxRows
    )
      throw offlineError("OFFLINE_COMBINED_INVENTORY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "netPosition") {
    const record = value as Record<string, unknown>;
    if (
      !record ||
      record.basisVersion !== "net-position-canonical-v3-3868" ||
      record.companyId !== companyId ||
      record.currency !== "USD" ||
      typeof record.asOf !== "string" ||
      !spec.url.endsWith(`toDate=${record.asOf}`) ||
      ![record.forUsTotal, record.onUsTotal, record.netPosition].every(
        (total) => typeof total === "number" && Number.isFinite(total)
      ) ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt))
    )
      throw offlineError("OFFLINE_NET_POSITION_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "netProfit") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    if (
      !record ||
      record.basisVersion !== "net-profit-statement-canonical-v1" ||
      record.companyId !== companyId ||
      record.currency !== "USD" ||
      record.startDate !== url.searchParams.get("startDate") ||
      record.endDate !== url.searchParams.get("endDate") ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt)) ||
      !record.leftPane ||
      typeof record.leftPane !== "object" ||
      Array.isArray(record.leftPane) ||
      !record.rightPane ||
      typeof record.rightPane !== "object" ||
      Array.isArray(record.rightPane)
    )
      throw offlineError("OFFLINE_NET_PROFIT_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "supplierProfit") {
    const record = value as Record<string, unknown>;
    if (
      !record ||
      record.basisVersion !== "supplier-profit-reconciliation-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      record.detailsTruncated === true ||
      record.itemsTruncated === true ||
      !Array.isArray(record.items) ||
      record.items.length > spec.maxRows
    )
      throw offlineError("OFFLINE_SUPPLIER_PROFIT_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "salesComparison") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const codes = url.searchParams.get("companyFilter")?.split(",") ?? [];
    if (
      !record ||
      record.basisVersion !== "sales-comparison-exact-v1" ||
      record.complete !== true ||
      !Array.isArray(record.companyCodes) ||
      JSON.stringify(record.companyCodes) !== JSON.stringify(codes) ||
      !Array.isArray(record.companyIds) ||
      record.companyIds.length !== codes.length ||
      !Array.isArray(record.companies) ||
      record.companies.length !== codes.length ||
      !Array.isArray(record.rows) ||
      record.rows.length > spec.maxRows ||
      record.startDate !== url.searchParams.get("startDate") ||
      record.endDate !== url.searchParams.get("endDate")
    )
      throw offlineError("OFFLINE_SALES_COMPARISON_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "salesSummary") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const scope = record.scope as Record<string, unknown> | null;
    const ids = (key: string) => url.searchParams.get(key)?.split(",").map(Number) ?? [];
    if (
      !record ||
      record.basisVersion !== "sales-summary-exact-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt)) ||
      !scope ||
      scope.startDate !== url.searchParams.get("startDate") ||
      scope.endDate !== url.searchParams.get("endDate") ||
      scope.grouping !== url.searchParams.get("grouping") ||
      scope.mergeView !== (url.searchParams.get("mergeView") === "true") ||
      scope.profitFilter !== url.searchParams.get("profitFilter") ||
      scope.search !== (url.searchParams.get("search") ?? "") ||
      JSON.stringify(scope.locationIds) !== JSON.stringify(ids("locationIds")) ||
      JSON.stringify(scope.stockGroupIds) !== JSON.stringify(ids("stockGroupIds")) ||
      !Array.isArray(record.groups) ||
      record.groups.length > spec.maxRows ||
      !record.totals ||
      typeof record.totals !== "object"
    )
      throw offlineError("OFFLINE_SALES_SUMMARY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "transferHistory") {
    const url = new URL(spec.url, "https://offline.invalid");
    const startDate = url.searchParams.get("startDate") ?? "";
    const endDate = url.searchParams.get("endDate") ?? "";
    const rows = value as Array<Record<string, unknown>>;
    if (
      !Array.isArray(rows) ||
      rows.length > spec.maxRows ||
      rows.some(
        (row) =>
          !row ||
          typeof row !== "object" ||
          typeof row.voucherNumber !== "string" ||
          typeof row.voucherDate !== "string" ||
          row.voucherDate < startDate ||
          row.voucherDate > endDate ||
          ![true, false, null].includes(row.inventoryApplied as boolean | null) ||
          typeof row.sourceLocationName !== "string" ||
          typeof row.destinationLocationName !== "string" ||
          !Number.isSafeInteger(row.itemCount) ||
          Number(row.itemCount) < 0 ||
          !Array.isArray(row.stockItemNames) ||
          row.stockItemNames.length > 1_000 ||
          row.stockItemNames.some((name) => typeof name !== "string") ||
          typeof row.createdAt !== "string" ||
          !Number.isFinite(Date.parse(row.createdAt))
      )
    )
      throw offlineError("OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "stockInSales") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const numeric = (candidate: unknown) => typeof candidate === "number" && Number.isFinite(candidate);
    const metricKeys = [
      "openingStockQty",
      "stockInQty",
      "stockOutQty",
      "closingStockQty",
      "closingStockValue",
      "totalSales",
      "costProfit",
    ];
    const validMetrics = (candidate: unknown) =>
      !!candidate &&
      typeof candidate === "object" &&
      metricKeys.every((key) => numeric((candidate as Record<string, unknown>)[key]));
    if (
      !record ||
      !Array.isArray(record.rows) ||
      record.rows.length > spec.maxRows ||
      record.rowCount !== record.rows.length ||
      !validMetrics(record.summary) ||
      record.rows.some((candidate) => {
        const row = candidate as Record<string, unknown>;
        return (
          !row ||
          typeof row !== "object" ||
          typeof row.periodKey !== "string" ||
          typeof row.periodStart !== "string" ||
          typeof row.periodEnd !== "string" ||
          row.periodStart < (url.searchParams.get("startDate") ?? "") ||
          row.periodEnd > (url.searchParams.get("endDate") ?? "") ||
          !validMetrics(row)
        );
      })
    )
      throw offlineError("OFFLINE_STOCK_IN_SALES_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "itemMarket") {
    const record = value as Record<string, unknown>;
    const rows = record?.rows as Array<Record<string, unknown>> | undefined;
    const summaries = record?.companySummaries as Array<Record<string, unknown>> | undefined;
    if (
      !record ||
      !Array.isArray(rows) ||
      rows.length > spec.maxRows ||
      !Array.isArray(summaries) ||
      rows.some((row) => row.companyId !== companyId) ||
      summaries.length !== 1 ||
      summaries[0]?.companyId !== companyId ||
      !record.summary ||
      typeof record.summary !== "object"
    )
      throw offlineError("OFFLINE_ITEM_MARKET_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "stockQueryPage") {
    const record = value as Record<string, unknown>;
    const scope = record?.scope as Record<string, unknown> | undefined;
    const url = new URL(spec.url, "https://offline.invalid");
    if (
      !record ||
      record.basisVersion !== "offline-stock-query-page-v1" ||
      record.companyId !== companyId ||
      record.completePage !== true ||
      !scope ||
      scope.page !== Number(url.searchParams.get("page")) ||
      scope.pageSize !== Number(url.searchParams.get("pageSize")) ||
      scope.search !== (url.searchParams.get("search") ?? "") ||
      record.page !== scope.page ||
      record.pageSize !== scope.pageSize ||
      !Array.isArray(record.data) ||
      record.data.length > spec.maxRows ||
      !Number.isSafeInteger(record.total) ||
      Number(record.total) < record.data.length ||
      !Number.isSafeInteger(record.totalPages) ||
      record.totalPages !== Math.ceil(Number(record.total) / Number(record.pageSize)) ||
      Number(record.page) > Math.max(1, Number(record.totalPages))
    )
      throw offlineError("OFFLINE_STOCK_QUERY_PAGE_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "offloadSearch") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    if (
      !record ||
      record.basisVersion !== "offline-offload-search-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      record.query !== url.searchParams.get("q") ||
      !Array.isArray(record.rows) ||
      record.rows.length > spec.maxRows
    )
      throw offlineError("OFFLINE_OFFLOAD_SEARCH_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "locationStockMovements") {
    const record = value as Record<string, unknown>;
    const scope = record?.scope as Record<string, unknown> | undefined;
    const match = spec.sourceUrl?.match(
      /^\/api\/offline-reports\/location-stock-movements\/(\d+)\/stock-items\/(\d+)\/vouchers\/(\d{4})\/(\d{1,2})$/
    );
    const data = record.data as Record<string, unknown> | undefined;
    const stockItem = data?.stockItem as Record<string, unknown> | undefined;
    const location = data?.location as Record<string, unknown> | undefined;
    if (
      !record ||
      record.basisVersion !== "offline-location-stock-movements-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      !match ||
      !scope ||
      scope.locationId !== Number(match[1]) ||
      scope.stockItemId !== Number(match[2]) ||
      scope.year !== Number(match[3]) ||
      scope.month !== Number(match[4]) ||
      !data ||
      stockItem?.id !== scope.stockItemId ||
      location?.id !== scope.locationId ||
      data.year !== scope.year ||
      data.month !== scope.month ||
      !Array.isArray(data.transactions) ||
      data.transactions.length > spec.maxRows
    )
      throw offlineError("OFFLINE_LOCATION_STOCK_MOVEMENTS_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "ledgerMonthly") {
    const record = value as Record<string, unknown>;
    const scope = record.scope as Record<string, unknown> | null;
    const data = record.data as Record<string, unknown> | null;
    const url = new URL(spec.url, "https://offline.invalid");
    if (
      !record ||
      record.basisVersion !== "offline-ledger-monthly-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt)) ||
      !scope ||
      !data ||
      scope.accountId !== Number(url.pathname.split("/").at(-1)) ||
      scope.startDate !== url.searchParams.get("startDate") ||
      scope.endDate !== url.searchParams.get("endDate") ||
      !Array.isArray(data.months) ||
      data.months.length !== 12
    )
      throw offlineError("OFFLINE_LEDGER_MONTHLY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "ledgerPeriod") {
    const record = value as Record<string, unknown>;
    const scope = record.scope as Record<string, unknown> | null;
    const data = record.data as Record<string, unknown> | null;
    const url = new URL(spec.url, "https://offline.invalid");
    if (
      !record ||
      record.basisVersion !== "offline-ledger-period-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt)) ||
      !scope ||
      !data ||
      scope.startDate !== url.searchParams.get("startDate") ||
      scope.endDate !== url.searchParams.get("endDate") ||
      data.companyId !== companyId ||
      Array.isArray((data as Record<string, unknown>).vouchers)
    )
      throw offlineError("OFFLINE_LEDGER_PERIOD_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "posDaybook") {
    const record = value as Record<string, unknown>;
    const scope = record.scope as Record<string, unknown> | null;
    const url = new URL(spec.sourceUrl ?? spec.url, "https://offline.invalid");
    if (
      !record ||
      record.basisVersion !== "offline-pos-daybook-v1" ||
      record.companyId !== companyId ||
      record.complete !== true ||
      typeof record.capturedAt !== "string" ||
      !Number.isFinite(Date.parse(record.capturedAt)) ||
      !scope ||
      scope.date !== url.searchParams.get("date") ||
      scope.locationId !== Number(url.searchParams.get("locationId")) ||
      !Array.isArray(record.rows) ||
      record.rows.length > spec.maxRows ||
      record.rows.some(
        (value) =>
          !value ||
          typeof value !== "object" ||
          (value as Record<string, unknown>).locationId !== scope.locationId ||
          (value as Record<string, unknown>).voucherDate !== scope.date
      )
    )
      throw offlineError("OFFLINE_POS_DAYBOOK_CAPTURE_INVALID");
    return;
  }
  if (!Array.isArray(value) || value.length > spec.maxRows)
    throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INVALID`);
  const pages = Number(response.headers.get("X-Total-Pages") ?? "1");
  const total = Number(response.headers.get("X-Total-Count") ?? value.length);
  if (pages !== 1 || total !== value.length) throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INCOMPLETE`);
}
