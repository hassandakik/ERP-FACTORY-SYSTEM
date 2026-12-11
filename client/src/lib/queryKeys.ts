import { companyQueryKey } from "./companyQueryScope";
import { canonicalApiUrl, companyDataKey } from "./frontendDataArchitecture";
import { API } from "@/lib/api/endpoints";

/**
 * Shared query-key factories for all heavy endpoints.
 *
 * Rules:
 *  - All callers of the same data MUST use exactly the same key so React Query
 *    deduplicates the request and shares the cache.
 *  - The first element of every key MUST be the real URL that the shared
 *    getQueryFn will fetch. Do NOT put a fake discriminator after the URL
 *    while relying on the shared query function.
 *  - Filters are normalised before inclusion: undefined/null/empty values are
 *    dropped, object keys are sorted, primitives are used directly.
 *  - Never place a new object literal directly in a key on every render.
 */

export function normalizeFilters(
  filters: Record<string, unknown> | null | undefined
): Record<string, unknown> | undefined {
  if (!filters) return undefined;
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(filters).sort()) {
    const value = filters[key];
    if (value !== undefined && value !== null && value !== "") clean[key] = value;
  }
  return Object.keys(clean).length ? clean : undefined;
}

export const companyKeys = {
  scoped: (url: string, companyId: number | string | null | undefined, ...parts: readonly unknown[]) =>
    companyQueryKey(url, companyId, ...parts),

  url: (requestUrl: string, companyId: number | string | null | undefined, ...identity: readonly unknown[]) =>
    companyDataKey(requestUrl, companyId, ...identity),

  reference: (url: string, companyId: number | string | null | undefined) => companyDataKey(url, companyId),

  accounts: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.accounts.all.path, params), companyId),

  vouchers: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.vouchers.root.path, params), companyId),

  dashboardCash: (companyId: number | string | null | undefined) =>
    companyDataKey("/api/dashboard-cash-accounts", companyId),

  dashboardPayables: (companyId: number | string | null | undefined) =>
    companyDataKey("/api/dashboard-payable-accounts", companyId),

  simpleTransfers: (companyId: number | string | null | undefined) =>
    companyDataKey("/api/simple-company-transfers", companyId),

  companyAccounts: (
    activeCompanyId: number | string | null | undefined,
    targetCompanyId: number | string | null | undefined
  ) => companyDataKey(`/api/company-accounts/${targetCompanyId ?? "no-company"}`, activeCompanyId, targetCompanyId),

  autoTransferConfig: (companyId: number | string | null | undefined, modulePrefix: string) =>
    companyDataKey(`${modulePrefix}/auto-transfer-config`, companyId),

  voucherSearch: (companyId: number | string | null | undefined, search: string) =>
    companyDataKey("/api/vouchers/search", companyId, search),
};

export const referenceKeys = {
  locations: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.locations.list.path, params), companyId),
  suppliers: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.suppliers.list.path, params), companyId),
  customers: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.customers.list.path, params), companyId),
  employees: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.employees.list.path, params), companyId),
  stockGroups: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.stockGroups.list.path, params), companyId),
  factoryWorkers: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.factory.workers.path, params), companyId),
  factoryBaleProducts: (
    companyId: number | string | null | undefined,
    params?: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.factory.baleProducts.path, params), companyId),
  userCompanies: () => ["/api/user/companies"] as const,
};

/**
 * One canonical shape for filtered, company-scoped list query keys.
 * The URL stays first for getQueryFn; the company remains a separate cache
 * identity, never a query-string argument sent to the API.
 */
function filteredCompanyListKey(
  url: string,
  companyId: number | string | undefined,
  filters?: Record<string, unknown>
) {
  return [url, companyId, normalizeFilters(filters)] as const;
}

export const factoryKeys = {
  bales: (companyId: number | string | undefined, filters?: Record<string, unknown>) =>
    filteredCompanyListKey(API.factory.bales.path, companyId, filters),
  stockAllocation: (companyId: number | string | undefined, filters?: Record<string, unknown>) =>
    filteredCompanyListKey("/api/factory/v5/stock-allocation", companyId, filters),
  daybook: (companyId: number | string | undefined, filters?: Record<string, unknown>) =>
    filteredCompanyListKey(API.factory.daybook.path, companyId, filters),
  stockEntryHistory: (companyId: number | string | undefined, filters?: Record<string, unknown>) =>
    filteredCompanyListKey("/api/factory/bales/stock-entry-history", companyId, filters),
};

export const inventoryKeys = {
  list: (companyId: number | string | undefined, filters?: Record<string, unknown>) =>
    filteredCompanyListKey("/api/inventory", companyId, filters),
};

export const stockItemKeys = {
  identity: (companyId: number | string | undefined) => ["/api/stock-items/light?profile=identity", companyId] as const,
  light: (companyId: number | string | undefined) => [API.stockItems.light.path, companyId] as const,
  full: (companyId: number | string | undefined) => [API.stockItems.list.path, companyId] as const,
  page: (
    companyId: number | string | undefined,
    params: Record<string, string | number | boolean | null | undefined>
  ) => companyDataKey(canonicalApiUrl(API.stockItems.list.path, params), companyId),
};

export const analyticsKeys = {
  locations: (companyId: number | undefined) => referenceKeys.locations(companyId),
  stockGroups: (companyId: number | undefined) => referenceKeys.stockGroups(companyId),
  suppliers: (companyId: number | undefined) => referenceKeys.suppliers(companyId),
  accounts: (companyId: number | undefined, startDate: string, endDate: string) =>
    companyKeys.accounts(companyId, { startDate, endDate }),
  financialSales: (companyId: number | undefined, dateRange: Record<string, string>) =>
    ["/api/financial/sales", companyId, normalizeFilters(dateRange)] as const,
  financialTransactions: (locationId: number | null, dateRange: Record<string, string>) =>
    ["/api/financial/sales", locationId, "transactions", normalizeFilters(dateRange)] as const,
  userCompanies: () => referenceKeys.userCompanies(),
  urlScoped: (url: string, companyId?: number) => [url, companyId] as const,
  factorySalesByCustomer: (companyId: number | undefined, url: string) =>
    ["/api/factory/analytics/sales-by-customer", companyId, url] as const,
  factoryPosSummary: (companyId: number | undefined, url: string) =>
    ["/api/factory/analytics/pos-summary", companyId, url] as const,
  netProfitStatement: (companyId: number | undefined, startDate: string, endDate: string) =>
    ["/api/reports/net-profit-statement", companyId, startDate, endDate] as const,
  openingStockSummary: (companyId: number | undefined, locationId: string) =>
    ["/api/reports/opening-stock-summary", companyId, locationId] as const,
};

type CompanyIdentity = number | string | null | undefined;

/**
 * Keys of the data the app shell reads at startup. GET /api/bootstrap seeds
 * every one of them in one response (lib/appBootstrap.ts), so each screen
 * that reads them must use exactly these keys or it fetches again.
 */
export const sessionKeys = {
  bootstrap: () => ["/api/bootstrap"] as const,
  authenticatedUser: () => [API.auth.me.path] as const,
  userCompanies: () => referenceKeys.userCompanies(),
  languagePreference: () => ["/api/language-preference"] as const,
  userPreferences: () => ["/api/user-preferences"] as const,
  christmasMode: () => ["/api/seasonal/christmas-mode"] as const,
  company: (companyId: CompanyIdentity) => [`/api/companies/${companyId}`] as const,
  companySettings: (companyId: CompanyIdentity) => companyQueryKey("/api/company-settings", companyId),
  erpPages: (companyId: CompanyIdentity) => companyQueryKey("/api/my-erp-pages", companyId),
};
