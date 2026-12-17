import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { discardPageResponse, pageReadContext, readPageResponse, savePageResponsesAtomically, type AtomicPageResponse } from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";

type Spec = { key: string; page: string; url: string; sourceUrl?: string; maxRows: number; shape?: "array" | "combined" | "netPosition" | "netProfit" | "supplierProfit" | "salesComparison" | "salesSummary" | "transferHistory" | "stockInSales" | "itemMarket" | "stockQueryPage" | "offloadSearch" | "locationStockMovements" | "ledgerMonthly" | "ledgerPeriod" | "posDaybook" };
type OpeningStockQuantity = { quantity: number };
type OpeningStockItem = { id: number; code: string; name: string; uom: string; opening: OpeningStockQuantity; closing: OpeningStockQuantity };
type OpeningStockGroup = { id: number; code: string; name: string; itemCount: number; opening: OpeningStockQuantity; closing: OpeningStockQuantity; items: OpeningStockItem[] };

function specs(actor: OfflineReadActor): Spec[][] {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture;
  if (!selected) return [];
  const result: Spec[][] = [];
  if (selected.containers) result.push([{ key: "containers", page: "/containers", url: OFFLINE_API.activeContainers, maxRows: 1_000 }]);
  if (selected.accounts) result.push([{ key: "accounts", page: "/accounts", url: OFFLINE_API.ledgerAccounts, maxRows: 10_000 }]);
  if (selected.parties) result.push([
    { key: "suppliers", page: "/parties", url: OFFLINE_API.suppliers, maxRows: 10_000 },
    { key: "customers", page: "/parties", url: OFFLINE_API.customers, maxRows: 10_000 },
  ]);
  if (selected.posCustomers) result.push([{ key: "posCustomers", page: "/pos-customers", url: OFFLINE_API.pos.customers, maxRows: 100_000 }]);
  if (selected.priceListLocationId) result.push([{ key: "priceList", page: "/pos-price-list", url: OFFLINE_API.pos.priceListForLocation(selected.priceListLocationId), maxRows: 100_000 }]);
  if (selected.combinedInventory) result.push([{ key: "combinedInventory", page: "/inventory", url: OFFLINE_API.reports.combinedInventory, maxRows: 5_000, shape: "combined" }]);
  if (selected.netPositionToDate) result.push([{ key: "netPosition", page: "/net-position-details", url: OFFLINE_API.reports.netPositionSummaryPage(`currency=USD&toDate=${selected.netPositionToDate}`), maxRows: 1, shape: "netPosition" }]);
  if (selected.netProfitStartDate && selected.netProfitEndDate) result.push([{ key: "netProfit", page: "/net-profit-report", url: OFFLINE_API.netProfitStatementPage(`startDate=${selected.netProfitStartDate}&endDate=${selected.netProfitEndDate}`), maxRows: 1, shape: "netProfit" }]);
  if (selected.supplierProfit) {
    const value = selected.supplierProfit;
    const query = new URLSearchParams({ supplierId: String(value.supplierId), startDate: value.startDate, endDate: value.endDate, grouping: value.grouping });
    if (value.groupId) query.set("groupId", String(value.groupId));
    result.push([{ key: "supplierProfit", page: "/supplier-profit-reconciliation", url: OFFLINE_API.supplierProfitPage(query), maxRows: 10_000, shape: "supplierProfit" }]);
  }
  if (selected.salesComparison) {
    const value = selected.salesComparison;
    const query = new URLSearchParams({ offlineScope: "exact-v1", companyFilter: value.companyCodes.join(","), startDate: value.startDate, endDate: value.endDate });
    result.push([{ key: "salesComparison", page: "/sales-report/comparison", url: OFFLINE_API.salesComparisonPage(query), maxRows: 10_000, shape: "salesComparison" }]);
  }
  if (selected.salesSummary) {
    const value = selected.salesSummary;
    const query = new URLSearchParams({ startDate: value.startDate, endDate: value.endDate, grouping: value.grouping, mergeView: String(value.mergeView), profitFilter: value.profitFilter });
    if (value.search) query.set("search", value.search);
    if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
    if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
    result.push([{ key: "salesSummary", page: "/sales-report", url: OFFLINE_API.reports.salesSummaryPage(query), maxRows: 10_000, shape: "salesSummary" }]);
  }
  if (selected.transferHistory) {
    const query = new URLSearchParams({
      startDate: selected.transferHistory.startDate,
      endDate: selected.transferHistory.endDate,
    });
    result.push([{
      key: "transferHistory",
      page: "/sales-tools?tab=transfers",
      url: OFFLINE_API.stockTransfersPage(query),
      maxRows: 5_000,
      shape: "transferHistory",
    }]);
  }
  if (selected.stockInSales) {
    const value = selected.stockInSales;
    const query = new URLSearchParams({ startDate: value.startDate, endDate: value.endDate, grouping: value.grouping, profitFilter: "all" });
    if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
    if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
    if (value.search) query.set("search", value.search);
    result.push([{ key: "stockInSales", page: "/stock-in-sales-report", url: OFFLINE_API.stockInSalesPage(query), maxRows: 10_000, shape: "stockInSales" }]);
  }
  if (selected.itemMarket) {
    const value = selected.itemMarket;
    const query = new URLSearchParams({ startDate: value.startDate, endDate: value.endDate, companyIds: String(actor.companyId) });
    if (value.search) query.set("search", value.search);
    if (value.stockGroupNames.length) query.set("stockGroupNames", value.stockGroupNames.join(","));
    result.push([{ key: "itemMarket", page: "/item-market-analysis", url: OFFLINE_API.itemMarketPage(query), maxRows: 10_000, shape: "itemMarket" }]);
  }
  if (selected.stockQueryPage) {
    const value = selected.stockQueryPage;
    const query = new URLSearchParams({ page: String(value.page), pageSize: String(value.pageSize) });
    if (value.search) query.set("search", value.search);
    result.push([{ key: "stockQueryPage", page: "/stock", url: OFFLINE_API.stockQueryPage(query), sourceUrl: OFFLINE_API.reports.stockQueryPage(query), maxRows: value.pageSize, shape: "stockQueryPage" }]);
  }
  if (selected.offloadSearch) {
    const query = new URLSearchParams({ q: selected.offloadSearch });
    result.push([{ key: "offloadSearch", page: "/stock", url: OFFLINE_API.offloadSearchPage(query), sourceUrl: OFFLINE_API.reports.offloadSearch(query), maxRows: 5_000, shape: "offloadSearch" }]);
  }
  if (selected.locationStockMovements) {
    const value = selected.locationStockMovements;
    const startDate = `${value.year}-${String(value.month).padStart(2, "0")}-01`;
    const endDate = new Date(Date.UTC(value.year, value.month, 0)).toISOString().slice(0, 10);
    const normalQuery = new URLSearchParams({ startDate, endDate });
    const path = `${value.locationId}/stock-items/${value.stockItemId}/vouchers/${value.year}/${value.month}`;
    result.push([{ key: "locationStockMovements", page: `/locations/${path}`, url: OFFLINE_API.locationStockMovementsPage(path, normalQuery), sourceUrl: OFFLINE_API.reports.locationStockMovements(path), maxRows: 20_000, shape: "locationStockMovements" }]);
  }
  if (selected.ledgerMonthly) {
    const { accountId, year } = selected.ledgerMonthly;
    const query = new URLSearchParams({ startDate: `${year}-01-01`, endDate: `${year}-12-31` });
    result.push([{ key: "ledgerMonthly", page: `/ledger-monthly/${accountId}`, url: OFFLINE_API.ledgerMonthlyPage(accountId, query), sourceUrl: OFFLINE_API.reports.ledgerMonthly(accountId, query), maxRows: 12, shape: "ledgerMonthly" }]);
  }
  if (selected.ledgerPeriod) {
    const { accountId, year, month } = selected.ledgerPeriod;
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const query = new URLSearchParams({ startDate, endDate });
    const path = `${accountId}/${year}/${month}`;
    result.push([{ key: "ledgerPeriod", page: `/ledger-vouchers/${path}`, url: OFFLINE_API.ledgerPeriodPage(path, query), sourceUrl: OFFLINE_API.reports.ledgerPeriod(path, query), maxRows: 1, shape: "ledgerPeriod" }]);
  }
  if (selected.posDaybook) {
    const { locationId, date } = selected.posDaybook;
    const normalQuery = new URLSearchParams({ startDate: date, endDate: date, locationId: String(locationId) });
    const sourceQuery = new URLSearchParams({ date, locationId: String(locationId) });
    result.push([{ key: "posDaybook", page: "/pos-daybook", url: OFFLINE_API.vouchersPage(normalQuery), sourceUrl: OFFLINE_API.reports.posDaybook(sourceQuery), maxRows: 20_000, shape: "posDaybook" }]);
  }
  return result;
}

function assertCompleteCapture(value: unknown, spec: Spec, response: Response, companyId: number) {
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
      !record.leftPane || typeof record.leftPane !== "object" || Array.isArray(record.leftPane) ||
      !record.rightPane || typeof record.rightPane !== "object" || Array.isArray(record.rightPane)
    ) throw offlineError("OFFLINE_NET_PROFIT_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "supplierProfit") {
    const record = value as Record<string, unknown>;
    if (!record || record.basisVersion !== "supplier-profit-reconciliation-v1" || record.companyId !== companyId || record.complete !== true || record.detailsTruncated === true || record.itemsTruncated === true || !Array.isArray(record.items) || record.items.length > spec.maxRows)
      throw offlineError("OFFLINE_SUPPLIER_PROFIT_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "salesComparison") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const codes = url.searchParams.get("companyFilter")?.split(",") ?? [];
    if (!record || record.basisVersion !== "sales-comparison-exact-v1" || record.complete !== true || !Array.isArray(record.companyCodes) || JSON.stringify(record.companyCodes) !== JSON.stringify(codes) || !Array.isArray(record.companyIds) || record.companyIds.length !== codes.length || !Array.isArray(record.companies) || record.companies.length !== codes.length || !Array.isArray(record.rows) || record.rows.length > spec.maxRows || record.startDate !== url.searchParams.get("startDate") || record.endDate !== url.searchParams.get("endDate"))
      throw offlineError("OFFLINE_SALES_COMPARISON_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "salesSummary") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const scope = record.scope as Record<string, unknown> | null;
    const ids = (key: string) => url.searchParams.get(key)?.split(",").map(Number) ?? [];
    if (!record || record.basisVersion !== "sales-summary-exact-v1" || record.companyId !== companyId || record.complete !== true || typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt)) || !scope || scope.startDate !== url.searchParams.get("startDate") || scope.endDate !== url.searchParams.get("endDate") || scope.grouping !== url.searchParams.get("grouping") || scope.mergeView !== (url.searchParams.get("mergeView") === "true") || scope.profitFilter !== url.searchParams.get("profitFilter") || scope.search !== (url.searchParams.get("search") ?? "") || JSON.stringify(scope.locationIds) !== JSON.stringify(ids("locationIds")) || JSON.stringify(scope.stockGroupIds) !== JSON.stringify(ids("stockGroupIds")) || !Array.isArray(record.groups) || record.groups.length > spec.maxRows || !record.totals || typeof record.totals !== "object")
      throw offlineError("OFFLINE_SALES_SUMMARY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "transferHistory") {
    const url = new URL(spec.url, "https://offline.invalid");
    const startDate = url.searchParams.get("startDate") ?? "";
    const endDate = url.searchParams.get("endDate") ?? "";
    const rows = value as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || rows.length > spec.maxRows || rows.some((row) =>
      !row || typeof row !== "object" || typeof row.voucherNumber !== "string" ||
      typeof row.voucherDate !== "string" || row.voucherDate < startDate || row.voucherDate > endDate ||
      ![true, false, null].includes(row.inventoryApplied as boolean | null) ||
      typeof row.sourceLocationName !== "string" || typeof row.destinationLocationName !== "string" ||
      !Number.isSafeInteger(row.itemCount) || Number(row.itemCount) < 0 ||
      !Array.isArray(row.stockItemNames) || row.stockItemNames.length > 1_000 ||
      row.stockItemNames.some((name) => typeof name !== "string") ||
      typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt))
    )) throw offlineError("OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "stockInSales") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const numeric = (candidate: unknown) => typeof candidate === "number" && Number.isFinite(candidate);
    const metricKeys = ["openingStockQty", "stockInQty", "stockOutQty", "closingStockQty", "closingStockValue", "totalSales", "costProfit"];
    const validMetrics = (candidate: unknown) => !!candidate && typeof candidate === "object" && metricKeys.every((key) => numeric((candidate as Record<string, unknown>)[key]));
    if (
      !record || !Array.isArray(record.rows) || record.rows.length > spec.maxRows ||
      record.rowCount !== record.rows.length || !validMetrics(record.summary) ||
      record.rows.some((candidate) => {
        const row = candidate as Record<string, unknown>;
        return !row || typeof row !== "object" || typeof row.periodKey !== "string" ||
          typeof row.periodStart !== "string" || typeof row.periodEnd !== "string" ||
          row.periodStart < (url.searchParams.get("startDate") ?? "") ||
          row.periodEnd > (url.searchParams.get("endDate") ?? "") || !validMetrics(row);
      })
    ) throw offlineError("OFFLINE_STOCK_IN_SALES_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "itemMarket") {
    const record = value as Record<string, unknown>;
    const rows = record?.rows as Array<Record<string, unknown>> | undefined;
    const summaries = record?.companySummaries as Array<Record<string, unknown>> | undefined;
    if (
      !record || !Array.isArray(rows) || rows.length > spec.maxRows || !Array.isArray(summaries) ||
      rows.some((row) => row.companyId !== companyId) || summaries.length !== 1 || summaries[0]?.companyId !== companyId ||
      !record.summary || typeof record.summary !== "object"
    ) throw offlineError("OFFLINE_ITEM_MARKET_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "stockQueryPage") {
    const record = value as Record<string, unknown>;
    const scope = record?.scope as Record<string, unknown> | undefined;
    const url = new URL(spec.url, "https://offline.invalid");
    if (!record || record.basisVersion !== "offline-stock-query-page-v1" || record.companyId !== companyId || record.completePage !== true || !scope || scope.page !== Number(url.searchParams.get("page")) || scope.pageSize !== Number(url.searchParams.get("pageSize")) || scope.search !== (url.searchParams.get("search") ?? "") || record.page !== scope.page || record.pageSize !== scope.pageSize || !Array.isArray(record.data) || record.data.length > spec.maxRows || !Number.isSafeInteger(record.total) || Number(record.total) < record.data.length || !Number.isSafeInteger(record.totalPages) || record.totalPages !== Math.ceil(Number(record.total) / Number(record.pageSize)) || Number(record.page) > Math.max(1, Number(record.totalPages))) throw offlineError("OFFLINE_STOCK_QUERY_PAGE_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "offloadSearch") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    if (!record || record.basisVersion !== "offline-offload-search-v1" || record.companyId !== companyId || record.complete !== true || record.query !== url.searchParams.get("q") || !Array.isArray(record.rows) || record.rows.length > spec.maxRows) throw offlineError("OFFLINE_OFFLOAD_SEARCH_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "locationStockMovements") {
    const record = value as Record<string, unknown>;
    const scope = record?.scope as Record<string, unknown> | undefined;
    const match = spec.sourceUrl?.match(/^\/api\/offline-reports\/location-stock-movements\/(\d+)\/stock-items\/(\d+)\/vouchers\/(\d{4})\/(\d{1,2})$/);
    const data = record.data as Record<string, unknown> | undefined;
    const stockItem = data?.stockItem as Record<string, unknown> | undefined;
    const location = data?.location as Record<string, unknown> | undefined;
    if (!record || record.basisVersion !== "offline-location-stock-movements-v1" || record.companyId !== companyId || record.complete !== true || !match || !scope || scope.locationId !== Number(match[1]) || scope.stockItemId !== Number(match[2]) || scope.year !== Number(match[3]) || scope.month !== Number(match[4]) || !data || stockItem?.id !== scope.stockItemId || location?.id !== scope.locationId || data.year !== scope.year || data.month !== scope.month || !Array.isArray(data.transactions) || data.transactions.length > spec.maxRows) throw offlineError("OFFLINE_LOCATION_STOCK_MOVEMENTS_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "ledgerMonthly") {
    const record = value as Record<string, unknown>;
    const scope = record.scope as Record<string, unknown> | null;
    const data = record.data as Record<string, unknown> | null;
    const url = new URL(spec.url, "https://offline.invalid");
    if (!record || record.basisVersion !== "offline-ledger-monthly-v1" || record.companyId !== companyId || record.complete !== true || typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt)) || !scope || !data || scope.accountId !== Number(url.pathname.split("/").at(-1)) || scope.startDate !== url.searchParams.get("startDate") || scope.endDate !== url.searchParams.get("endDate") || !Array.isArray(data.months) || data.months.length !== 12)
      throw offlineError("OFFLINE_LEDGER_MONTHLY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "ledgerPeriod") {
    const record = value as Record<string, unknown>;
    const scope = record.scope as Record<string, unknown> | null;
    const data = record.data as Record<string, unknown> | null;
    const url = new URL(spec.url, "https://offline.invalid");
    if (!record || record.basisVersion !== "offline-ledger-period-v1" || record.companyId !== companyId || record.complete !== true || typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt)) || !scope || !data || scope.startDate !== url.searchParams.get("startDate") || scope.endDate !== url.searchParams.get("endDate") || data.companyId !== companyId || Array.isArray((data as Record<string, unknown>).vouchers))
      throw offlineError("OFFLINE_LEDGER_PERIOD_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "posDaybook") {
    const record = value as Record<string, unknown>;
    const scope = record.scope as Record<string, unknown> | null;
    const url = new URL(spec.sourceUrl ?? spec.url, "https://offline.invalid");
    if (!record || record.basisVersion !== "offline-pos-daybook-v1" || record.companyId !== companyId || record.complete !== true || typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt)) || !scope || scope.date !== url.searchParams.get("date") || scope.locationId !== Number(url.searchParams.get("locationId")) || !Array.isArray(record.rows) || record.rows.length > spec.maxRows || record.rows.some((value) => !value || typeof value !== "object" || (value as Record<string, unknown>).locationId !== scope.locationId || (value as Record<string, unknown>).voucherDate !== scope.date))
      throw offlineError("OFFLINE_POS_DAYBOOK_CAPTURE_INVALID");
    return;
  }
  if (!Array.isArray(value) || value.length > spec.maxRows) throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INVALID`);
  const pages = Number(response.headers.get("X-Total-Pages") ?? "1");
  const total = Number(response.headers.get("X-Total-Count") ?? value.length);
  if (pages !== 1 || total !== value.length) throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INCOMPLETE`);
}

function openingStockCapture(value: unknown, actor: OfflineReadActor, selectedLocationIds: number[]) {
  const record = value as Record<string, unknown>;
  const groups = record?.groups as OpeningStockGroup[] | undefined;
  const locationIds = record?.locationIds as number[] | undefined;
  const quantity = (candidate: unknown) => {
    const row = candidate as Record<string, unknown> | null;
    return !!row && typeof row.quantity === "number" && Number.isFinite(row.quantity);
  };
  const item = (candidate: unknown) => {
    const row = candidate as OpeningStockItem;
    return !!row && Number.isSafeInteger(row.id) && row.id > 0 && typeof row.code === "string" &&
      typeof row.name === "string" && typeof row.uom === "string" && quantity(row.opening) && quantity(row.closing);
  };
  const quantityValue = (candidate: unknown) => Number((candidate as OpeningStockQuantity | null)?.quantity);
  const sameQuantity = (left: number, right: number) =>
    Number.isFinite(left) && Number.isFinite(right) &&
    Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right));
  const totalItems = Array.isArray(groups) ? groups.reduce((sum, group) => sum + (Array.isArray(group.items) ? group.items.length : 0), 0) : -1;
  const itemIds = Array.isArray(groups) ? groups.flatMap((group) => Array.isArray(group.items) ? group.items.map((row) => row.id) : []) : [];
  const grandTotal = record?.grandTotal as { opening?: OpeningStockQuantity; closing?: OpeningStockQuantity } | undefined;
  const groupOpeningTotal = Array.isArray(groups) ? groups.reduce((sum, group) => sum + quantityValue(group.opening), 0) : NaN;
  const groupClosingTotal = Array.isArray(groups) ? groups.reduce((sum, group) => sum + quantityValue(group.closing), 0) : NaN;
  if (
    !record || record.basisVersion !== "opening-stock-atomic-v1" || record.companyId !== actor.companyId ||
    record.complete !== true || typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt)) ||
    typeof record.revision !== "string" || !record.revision || !Array.isArray(locationIds) || !locationIds.length ||
    locationIds.length > 100 || locationIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(locationIds).size !== locationIds.length ||
    (selectedLocationIds.length > 0 && JSON.stringify(locationIds) !== JSON.stringify(selectedLocationIds)) ||
    !Array.isArray(groups) || groups.length > 250 || record.totalGroups !== groups.length ||
    record.totalItems !== totalItems || totalItems > 5_000 ||
    groups.some((group) => !group || !Number.isSafeInteger(group.id) || group.id <= 0 || typeof group.code !== "string" ||
      typeof group.name !== "string" || !Number.isSafeInteger(group.itemCount) || group.itemCount !== group.items?.length ||
      !quantity(group.opening) || !quantity(group.closing) || !Array.isArray(group.items) || !group.items.every(item) ||
      !sameQuantity(quantityValue(group.opening), group.items.reduce((sum, row) => sum + quantityValue(row.opening), 0)) ||
      !sameQuantity(quantityValue(group.closing), group.items.reduce((sum, row) => sum + quantityValue(row.closing), 0))) ||
    new Set(groups.map((group) => group.id)).size !== groups.length || new Set(itemIds).size !== itemIds.length ||
    !grandTotal || !quantity(grandTotal.opening) || !quantity(grandTotal.closing) ||
    !sameQuantity(quantityValue(grandTotal.opening), groupOpeningTotal) ||
    !sameQuantity(quantityValue(grandTotal.closing), groupClosingTotal)
  ) throw offlineError("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
  // Every field below was validated above; grandTotal keeps its original object for publication.
  const validatedGrandTotal = grandTotal as { opening: OpeningStockQuantity; closing: OpeningStockQuantity };
  return {
    basisVersion: record.basisVersion, companyId: record.companyId, locationIds, capturedAt: record.capturedAt,
    revision: record.revision, complete: record.complete, totalGroups: record.totalGroups, totalItems: record.totalItems,
    grandTotal: validatedGrandTotal, groups,
  };
}

function derivedResponse(body: unknown, source: Response): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  const scope = source.headers.get("X-ERP-Offline-Read-Scope");
  if (scope) headers.set("X-ERP-Offline-Read-Scope", scope);
  return new Response(JSON.stringify(body), { status: 200, headers });
}

function publishedBody(value: unknown, spec: Spec): unknown {
  const record = value as Record<string, unknown>;
  if (spec.shape === "stockQueryPage") return { data: record.data, page: record.page, pageSize: record.pageSize, total: record.total, totalPages: record.totalPages };
  if (spec.shape === "offloadSearch") return record.rows;
  if (spec.shape === "locationStockMovements") return record.data;
  if (spec.shape === "ledgerMonthly" || spec.shape === "ledgerPeriod") return record.data;
  if (spec.shape === "posDaybook") return record.rows;
  return value;
}

async function prepareOpeningStock(actor: OfflineReadActor, signal: AbortSignal | undefined, company: ReturnType<typeof captureCompanyReadSnapshot>) {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds;
  if (selected === null || selected === undefined) return false;
  const selectedLocationIds = [...selected].sort((a, b) => a - b);
  const query = new URLSearchParams();
  if (selectedLocationIds.length) query.set("locationIds", selectedLocationIds.join(","));
  const sourceUrl = OFFLINE_API.reports.openingStock(query);
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw offlineError("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const summaryContext = pageReadContext(OFFLINE_API.openingStockSummary, { signal }, company, "/opening-stock");
  if (!summaryContext) throw offlineError("OFFLINE_OPENING_STOCK_SCOPE_INVALID");
  const source = await transport(sourceUrl, {
    credentials: "include", cache: "no-store", redirect: "error", signal,
    headers: { "X-ERP-Offline-Read": "1" },
  });
  if (!source.ok) {
    if (source.status === 401 || source.status === 403) await discardPageResponse(summaryContext, true);
    throw offlineError(`OFFLINE_OPENING_STOCK_PREP_HTTP_${source.status}`);
  }
  const capture = openingStockCapture(await source.json(), actor, selectedLocationIds);
  const offlineScope = {
    basisVersion: capture.basisVersion,
    companyId: capture.companyId,
    locationIds: capture.locationIds,
    capturedAt: capture.capturedAt,
    revision: capture.revision,
    complete: true,
  };
  const publication: AtomicPageResponse[] = [{
    context: summaryContext,
    response: derivedResponse({
      stockGroups: capture.groups.map(({ items: _items, ...group }) => group),
      grandTotal: capture.grandTotal,
      filters: { locationId: null },
      offlineScope,
    }, source),
  }];
  for (const group of capture.groups) {
    const url = OFFLINE_API.openingStockItems(group.id);
    const context = pageReadContext(url, { signal }, company, `/opening-stock/${group.id}`);
    if (!context) throw offlineError("OFFLINE_OPENING_STOCK_SCOPE_INVALID");
    publication.push({
      context,
      response: derivedResponse({
        stockGroup: { id: group.id, code: group.code, name: group.name },
        items: group.items.map((item) => ({
          id: item.id, code: item.code, name: item.name, uom: item.uom,
          opening: item.opening, closing: item.closing,
        })),
        offlineScope,
      }, source),
    });
  }
  if (!(await savePageResponsesAtomically(publication))) throw offlineError("OFFLINE_OPENING_STOCK_NOT_PUBLISHED");
  return true;
}

export async function prepareSelectedSingleCaptures(actor: OfflineReadActor, signal?: AbortSignal) {
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw offlineError("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw offlineError("OFFLINE_PREP_SCOPE_CHANGED");
  const ready: string[] = [];
  if (await prepareOpeningStock(actor, signal, company)) ready.push("openingStock");
  for (const group of specs(actor)) {
    const publication: AtomicPageResponse[] = [];
    for (const spec of group) {
      const context = pageReadContext(spec.url, { signal }, company, spec.page);
      if (!context) throw offlineError("OFFLINE_SINGLE_CAPTURE_SCOPE_INVALID");
      const response = await transport(spec.sourceUrl ?? spec.url, {
        credentials: "include", cache: "no-store", redirect: "error", signal,
        headers: { "X-ERP-Offline-Read": "1" },
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) await discardPageResponse(context, true);
        throw offlineError(`OFFLINE_${spec.key.toUpperCase()}_PREP_HTTP_${response.status}`);
      }
      const body = await response.clone().json();
      assertCompleteCapture(body, spec, response, actor.companyId);
      publication.push({ context, response: spec.sourceUrl ? derivedResponse(publishedBody(body, spec), response) : response });
      ready.push(spec.key);
    }
    if (!(await savePageResponsesAtomically(publication))) throw offlineError("OFFLINE_SINGLE_CAPTURE_NOT_PUBLISHED");
  }
  return { state: "complete" as const, ready };
}

export async function readPreparedSingleCaptures(actor: OfflineReadActor) {
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return [];
  const ready: string[] = [];
  const openingSelection = loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds;
  if (openingSelection !== null && openingSelection !== undefined) {
    const context = pageReadContext(OFFLINE_API.openingStockSummary, undefined, company, "/opening-stock");
    const response = context ? await readPageResponse(context) : null;
    if (response) {
      try {
        const value = await response.json() as Record<string, unknown>;
        const groups = value.stockGroups as Array<Record<string, unknown>>;
        const scope = value.offlineScope as Record<string, unknown>;
        if (Array.isArray(groups) && scope?.basisVersion === "opening-stock-atomic-v1") {
          let complete = true;
          for (const group of groups) {
            const id = Number(group.id);
            const detailContext = pageReadContext(OFFLINE_API.openingStockItems(id), undefined, company, `/opening-stock/${id}`);
            const detail = detailContext ? await readPageResponse(detailContext) : null;
            if (!detail) { complete = false; break; }
            const detailBody = await detail.json() as Record<string, unknown>;
            const detailScope = detailBody.offlineScope as Record<string, unknown>;
            if (detailScope?.revision !== scope.revision) { complete = false; break; }
          }
          if (complete) ready.push("openingStock");
        }
      } catch { /* fail closed */ }
    }
  }
  for (const group of specs(actor)) for (const spec of group) {
    const context = pageReadContext(spec.url, undefined, company, spec.page);
    if (context && await readPageResponse(context)) ready.push(spec.key);
  }
  return ready;
}
