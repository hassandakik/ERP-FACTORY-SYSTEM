import { API } from "@/lib/api/endpoints";
export const QUERY_STALE_TIMES = {
  live: 15_000,
  liveCount: 45_000,
  access: 5 * 60_000,
  settings: 15 * 60_000,
  referenceData: 30 * 60_000,
} as const;

export const QUERY_GC_TIMES = {
  live: 10 * 60_000,
  liveCount: 10 * 60_000,
  access: 30 * 60_000,
  settings: 2 * 60 * 60_000,
  referenceData: 2 * 60 * 60_000,
} as const;

export const DEFAULT_QUERY_STALE_TIME = 5 * 60_000;

/**
 * Exact JSON endpoints whose values are stable reference data. Query strings do
 * not change the policy, while descendants such as /api/locations/1/inventory
 * deliberately do not inherit the long reference-data lifetime.
 */
export const STABLE_REFERENCE_API_ENDPOINTS = [
  API.ledgerAccounts.list.path,
  "/api/ledger-accounts/parent-groups",
  API.locations.list.path,
  API.suppliers.list.path,
  API.customers.list.path,
  API.bankAccounts.list.path,
  "/api/fixed-assets",
  API.stockGroups.list.path,
  "/api/stock-categories",
  "/api/stock-grades",
  API.stockItems.light.path,
  "/api/stock-items/all-code-aliases",
  "/api/worker-groups/with-members",
  "/api/employee-groups",
  "/api/user/companies",
  "/api/payroll/bonus-locations",
  API.factory.baleProducts.path,
  API.factory.categories.path,
  API.factory.workers.path,
  API.factory.employees.path,
  "/api/factory/cash-accounts",
  API.factory.customers.path,
  API.factory.suppliers.path,
  "/api/factory/worker-categories",
] as const;

export const STABLE_SETTINGS_API_ENDPOINTS = [
  "/api/company-settings",
  API.factory.settings.path,
  "/api/user/preferences",
] as const;

export const ACCESS_API_ENDPOINTS = ["/api/my-erp-pages", API.factory.myAccess.path] as const;

/**
 * Transactional families whose values can change as part of normal ERP/Factory
 * operations. These remain event-driven, but when a screen was not mounted at
 * the moment of a WebSocket event it must not be allowed to reuse a 5-minute-old
 * snapshot on the next navigation/reconnect.
 *
 * Stable exact endpoints above win before family matching, so `/api/locations`
 * can remain reference data while `/api/locations/7/inventory` is live.
 */
export const LIVE_TRANSACTIONAL_API_FAMILIES = [
  "/api/accounts",
  "/api/bales",
  API.containers.list.path,
  "/api/credit-notes",
  API.daybook.root.path,
  API.employees.list.path,
  "/api/fiscal-transfers",
  "/api/global-transactions",
  "/api/global/transactions",
  "/api/import",
  "/api/inventory",
  "/api/location-inventory",
  API.locations.list.path,
  "/api/payroll",
  "/api/pending-loadings",
  "/api/pos",
  "/api/sales",
  "/api/sp",
  "/api/stock",
  "/api/stock-transfer",
  API.stockTransfers.root.path,
  "/api/voucher-entries",
  API.vouchers.root.path,
  "/api/factory",
  "/api/factory-payroll",
] as const;

function apiPathname(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const pathname = value.split("?", 1)[0].replace(/\/+$/, "");
  return pathname || "/";
}

function matchesEndpoint(value: unknown, endpoints: readonly string[]): boolean {
  const pathname = apiPathname(value);
  return pathname !== null && endpoints.includes(pathname);
}

function matchesFamily(value: unknown, families: readonly string[]): boolean {
  const pathname = apiPathname(value);
  if (pathname === null) return false;
  return families.some((family) => pathname === family || pathname.startsWith(`${family}/`));
}

export function isLiveTransactionalQueryKey(queryKey: readonly unknown[]): boolean {
  const requestUrl = queryKey[0];
  if (matchesEndpoint(requestUrl, STABLE_REFERENCE_API_ENDPOINTS)) return false;
  if (matchesEndpoint(requestUrl, STABLE_SETTINGS_API_ENDPOINTS)) return false;
  if (matchesEndpoint(requestUrl, ACCESS_API_ENDPOINTS)) return false;
  return matchesFamily(requestUrl, LIVE_TRANSACTIONAL_API_FAMILIES);
}

export function staleTimeForQueryKey(queryKey: readonly unknown[]): number {
  const requestUrl = queryKey[0];
  if (matchesEndpoint(requestUrl, STABLE_REFERENCE_API_ENDPOINTS)) {
    return QUERY_STALE_TIMES.referenceData;
  }
  if (matchesEndpoint(requestUrl, STABLE_SETTINGS_API_ENDPOINTS)) {
    return QUERY_STALE_TIMES.settings;
  }
  if (matchesEndpoint(requestUrl, ACCESS_API_ENDPOINTS)) {
    return QUERY_STALE_TIMES.access;
  }
  if (isLiveTransactionalQueryKey(queryKey)) {
    return QUERY_STALE_TIMES.live;
  }
  return DEFAULT_QUERY_STALE_TIME;
}

/** Poll only while this browser tab is visible. */
export function visibleTabInterval(intervalMs: number) {
  return () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return false;
    }
    return intervalMs;
  };
}

export const stableReferenceQueryPolicy = {
  staleTime: QUERY_STALE_TIMES.referenceData,
  gcTime: QUERY_GC_TIMES.referenceData,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

export const stableSettingsQueryPolicy = {
  staleTime: QUERY_STALE_TIMES.settings,
  gcTime: QUERY_GC_TIMES.settings,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

export const accessQueryPolicy = {
  staleTime: QUERY_STALE_TIMES.access,
  gcTime: QUERY_GC_TIMES.access,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;

export function liveCountQueryPolicy(intervalMs = 60_000) {
  return {
    staleTime: QUERY_STALE_TIMES.liveCount,
    gcTime: QUERY_GC_TIMES.liveCount,
    refetchInterval: visibleTabInterval(intervalMs),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  } as const;
}
