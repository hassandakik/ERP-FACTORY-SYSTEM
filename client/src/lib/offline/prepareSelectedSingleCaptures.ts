import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { discardPageResponse, pageReadContext, readPageResponse, savePageResponsesAtomically, type AtomicPageResponse } from "./offlinePageSnapshots";
import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

type Spec = { key: string; page: string; url: string; maxRows: number };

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
  return result;
}

function assertCompleteArray(value: unknown, spec: Spec, response: Response) {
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
      assertCompleteArray(body, spec, response);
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
