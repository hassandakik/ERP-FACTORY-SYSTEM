import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { discardPageResponse, pageReadContext, readPageResponse, savePageResponsesAtomically, type AtomicPageResponse } from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

type Spec = { key: string; page: string; url: string; maxRows: number; shape?: "array" | "combined" | "netPosition" | "netProfit" | "supplierProfit" | "salesComparison" | "salesSummary" };

function specs(actor: OfflineReadActor): Spec[][] {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture;
  if (!selected) return [];
  const result: Spec[][] = [];
  if (selected.containers) result.push([{ key: "containers", page: "/containers", url: "/api/containers/active", maxRows: 1_000 }]);
  if (selected.accounts) result.push([{ key: "accounts", page: "/accounts", url: "/api/ledger-accounts", maxRows: 10_000 }]);
  if (selected.parties) result.push([
    { key: "suppliers", page: "/parties", url: "/api/suppliers", maxRows: 10_000 },
    { key: "customers", page: "/parties", url: "/api/customers", maxRows: 10_000 },
  ]);
  if (selected.posCustomers) result.push([{ key: "posCustomers", page: "/pos-customers", url: "/api/pos/customers", maxRows: 100_000 }]);
  if (selected.priceListLocationId) result.push([{ key: "priceList", page: "/pos-price-list", url: `/api/pos/price-list?locationId=${selected.priceListLocationId}`, maxRows: 100_000 }]);
  if (selected.combinedInventory) result.push([{ key: "combinedInventory", page: "/inventory", url: "/api/offline-reports/combined-inventory", maxRows: 5_000, shape: "combined" }]);
  if (selected.netPositionToDate) result.push([{ key: "netPosition", page: "/net-position-details", url: `/api/offline-reports/net-position-summary?currency=USD&toDate=${selected.netPositionToDate}`, maxRows: 1, shape: "netPosition" }]);
  if (selected.netProfitStartDate && selected.netProfitEndDate) result.push([{ key: "netProfit", page: "/net-profit-report", url: `/api/reports/net-profit-statement?startDate=${selected.netProfitStartDate}&endDate=${selected.netProfitEndDate}`, maxRows: 1, shape: "netProfit" }]);
  if (selected.supplierProfit) {
    const value = selected.supplierProfit;
    const query = new URLSearchParams({ supplierId: String(value.supplierId), startDate: value.startDate, endDate: value.endDate, grouping: value.grouping });
    if (value.groupId) query.set("groupId", String(value.groupId));
    result.push([{ key: "supplierProfit", page: "/supplier-profit-reconciliation", url: `/api/supplier-profit-reconciliation/report?${query}`, maxRows: 10_000, shape: "supplierProfit" }]);
  }
  if (selected.salesComparison) {
    const value = selected.salesComparison;
    const query = new URLSearchParams({ offlineScope: "exact-v1", companyFilter: value.companyCodes.join(","), startDate: value.startDate, endDate: value.endDate });
    result.push([{ key: "salesComparison", page: "/sales-report/comparison", url: `/api/dashboard/sales-report-comparison?${query}`, maxRows: 10_000, shape: "salesComparison" }]);
  }
  if (selected.salesSummary) {
    const value = selected.salesSummary;
    const query = new URLSearchParams({ startDate: value.startDate, endDate: value.endDate, grouping: value.grouping, mergeView: String(value.mergeView), profitFilter: value.profitFilter });
    if (value.search) query.set("search", value.search);
    if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
    if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
    result.push([{ key: "salesSummary", page: "/sales-report", url: `/api/offline-reports/sales-summary?${query}`, maxRows: 10_000, shape: "salesSummary" }]);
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
      throw new Error("OFFLINE_COMBINED_INVENTORY_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "netPosition") {
    const record = value as Record<string, unknown>;
    if (
      !record ||
      record.basisVersion !== "net-position-canonical-v2-3858" ||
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
      throw new Error("OFFLINE_NET_POSITION_CAPTURE_INVALID");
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
    ) throw new Error("OFFLINE_NET_PROFIT_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "supplierProfit") {
    const record = value as Record<string, unknown>;
    if (!record || record.basisVersion !== "supplier-profit-reconciliation-v1" || record.companyId !== companyId || record.complete !== true || record.detailsTruncated === true || record.itemsTruncated === true || !Array.isArray(record.items) || record.items.length > spec.maxRows)
      throw new Error("OFFLINE_SUPPLIER_PROFIT_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "salesComparison") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const codes = url.searchParams.get("companyFilter")?.split(",") ?? [];
    if (!record || record.basisVersion !== "sales-comparison-exact-v1" || record.complete !== true || !Array.isArray(record.companyCodes) || JSON.stringify(record.companyCodes) !== JSON.stringify(codes) || !Array.isArray(record.companyIds) || record.companyIds.length !== codes.length || !Array.isArray(record.companies) || record.companies.length !== codes.length || !Array.isArray(record.rows) || record.rows.length > spec.maxRows || record.startDate !== url.searchParams.get("startDate") || record.endDate !== url.searchParams.get("endDate"))
      throw new Error("OFFLINE_SALES_COMPARISON_CAPTURE_INVALID");
    return;
  }
  if (spec.shape === "salesSummary") {
    const record = value as Record<string, unknown>;
    const url = new URL(spec.url, "https://offline.invalid");
    const scope = record.scope as Record<string, unknown> | null;
    const ids = (key: string) => url.searchParams.get(key)?.split(",").map(Number) ?? [];
    if (!record || record.basisVersion !== "sales-summary-exact-v1" || record.companyId !== companyId || record.complete !== true || typeof record.capturedAt !== "string" || !Number.isFinite(Date.parse(record.capturedAt)) || !scope || scope.startDate !== url.searchParams.get("startDate") || scope.endDate !== url.searchParams.get("endDate") || scope.grouping !== url.searchParams.get("grouping") || scope.mergeView !== (url.searchParams.get("mergeView") === "true") || scope.profitFilter !== url.searchParams.get("profitFilter") || scope.search !== (url.searchParams.get("search") ?? "") || JSON.stringify(scope.locationIds) !== JSON.stringify(ids("locationIds")) || JSON.stringify(scope.stockGroupIds) !== JSON.stringify(ids("stockGroupIds")) || !Array.isArray(record.groups) || record.groups.length > spec.maxRows || !record.totals || typeof record.totals !== "object")
      throw new Error("OFFLINE_SALES_SUMMARY_CAPTURE_INVALID");
    return;
  }
  if (!Array.isArray(value) || value.length > spec.maxRows) throw new Error(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INVALID`);
  const pages = Number(response.headers.get("X-Total-Pages") ?? "1");
  const total = Number(response.headers.get("X-Total-Count") ?? value.length);
  if (pages !== 1 || total !== value.length) throw new Error(`OFFLINE_${spec.key.toUpperCase()}_CAPTURE_INCOMPLETE`);
}

export async function prepareSelectedSingleCaptures(actor: OfflineReadActor, signal?: AbortSignal) {
  const transport = getOfflineBackgroundTransport();
  if (!transport) throw new Error("OFFLINE_PREP_LIVE_TRANSPORT_REQUIRED");
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) throw new Error("OFFLINE_PREP_SCOPE_CHANGED");
  const ready: string[] = [];
  for (const group of specs(actor)) {
    const publication: AtomicPageResponse[] = [];
    for (const spec of group) {
      const context = pageReadContext(spec.url, { signal }, company, spec.page);
      if (!context) throw new Error("OFFLINE_SINGLE_CAPTURE_SCOPE_INVALID");
      const response = await transport(spec.url, {
        credentials: "include", cache: "no-store", redirect: "error", signal,
        headers: { "X-ERP-Offline-Read": "1" },
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) await discardPageResponse(context, true);
        throw new Error(`OFFLINE_${spec.key.toUpperCase()}_PREP_HTTP_${response.status}`);
      }
      const body = await response.clone().json();
      assertCompleteCapture(body, spec, response, actor.companyId);
      publication.push({ context, response });
      ready.push(spec.key);
    }
    if (!(await savePageResponsesAtomically(publication))) throw new Error("OFFLINE_SINGLE_CAPTURE_NOT_PUBLISHED");
  }
  return { state: "complete" as const, ready };
}

export async function readPreparedSingleCaptures(actor: OfflineReadActor) {
  const company = captureCompanyReadSnapshot();
  if (company.companyId !== actor.companyId) return [];
  const ready: string[] = [];
  for (const group of specs(actor)) for (const spec of group) {
    const context = pageReadContext(spec.url, undefined, company, spec.page);
    if (context && await readPageResponse(context)) ready.push(spec.key);
  }
  return ready;
}
