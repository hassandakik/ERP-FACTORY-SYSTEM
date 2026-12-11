import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { discardPageResponse, pageReadContext, readPageResponse, savePageResponsesAtomically, type AtomicPageResponse } from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

type Spec = { key: string; page: string; url: string; maxRows: number; shape?: "array" | "combined" | "netPosition" | "netProfit" };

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
