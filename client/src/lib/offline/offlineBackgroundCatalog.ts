import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { CompanyType } from "@/contracts/sessionContracts";

/** Reviewed business list/report GETs only. Never enumerate the route manifest
 * or replay arbitrary observed URLs: some GET routes trigger external actions.
 * Keep the actual screen path in the key and in Factory access headers. */
export interface OfflineSeedRead {
  page: string;
  url: string;
}

const ERP: OfflineSeedRead[] = [
  { page: "/inventory", url: "/api/inventory" },
  { page: "/inventory", url: "/api/containers" },
  { page: "/stock", url: "/api/stock-items/light" },
  { page: "/stock", url: "/api/stock-groups" },
  { page: "/parties", url: "/api/customers" },
  { page: "/parties", url: "/api/suppliers" },
  { page: "/parties", url: "/api/offline-reports/customer-balances" },
  { page: "/parties", url: "/api/offline-reports/supplier-balances" },
  { page: "/accounts", url: "/api/offline-reports/account-balances" },
  { page: "/vouchers", url: "/api/ledger-accounts" },
  { page: "/daybook", url: "/api/daybook" },
  { page: "/net-position-details", url: "/api/stats/net-profit?stockAdjustments=1" },
  { page: "/net-position-details", url: "/api/stats/net-profit?stockAdjustments=1&reconcile=1" },
  { page: "/tracking", url: "/api/containers" },
  { page: "/", url: "/api/containers" },
];
const POS: OfflineSeedRead[] = [
  { page: "/pos", url: "/api/pos/drafts" },
  { page: "/pos", url: "/api/pos/price-list" },
  { page: "/pos-price-list", url: "/api/pos/price-list" },
  { page: "/pos-containers", url: "/api/pos/containers-otw" },
];
const FACTORY: OfflineSeedRead[] = [
  { page: "/factory/containers", url: "/api/factory/containers" },
  { page: "/factory/suppliers", url: "/api/factory/suppliers" },
  { page: "/factory/suppliers", url: "/api/factory/suppliers/with-balances" },
  { page: "/factory/bale-products", url: "/api/factory/bale-products" },
  { page: "/factory/bale-products", url: "/api/factory/categories" },
  { page: "/factory/raw-stock", url: "/api/factory/raw-stock" },
  { page: "/factory/daybook", url: "/api/factory/daybook" },
  { page: "/factory/production-summary", url: "/api/factory/production-summary" },
  { page: "/factory/monthly-production-matrix", url: "/api/factory/monthly-production-matrix" },
  { page: "/factory/net-position-details", url: "/api/factory/net-position" },
  { page: "/factory/sales/loadings", url: "/api/factory/customer-orders" },
  { page: "/factory/contacts", url: "/api/factory/customers" },
  { page: "/factory/accounts", url: "/api/ledger-accounts" },
];
const RETAIL: OfflineSeedRead[] = [
  { page: "/retail/inventory", url: "/api/retail/brands" },
  { page: "/retail/inventory", url: "/api/retail/styles" },
  { page: "/retail/inventory", url: "/api/retail/products-page" },
  { page: "/retail/pos", url: "/api/retail/products" },
  { page: "/retail/pos", url: "/api/pos/drafts" },
];
const PROPERTIES: OfflineSeedRead[] = [
  { page: "/properties/accounts", url: "/api/ledger-accounts" },
  { page: "/properties/vouchers", url: "/api/vouchers" },
  { page: "/properties/daybook", url: "/api/daybook" },
  { page: "/properties/containers", url: "/api/containers" },
  { page: "/properties/suppliers", url: "/api/suppliers" },
  { page: "/properties/rentals", url: "/api/properties/rental/units" },
  { page: "/properties/rentals", url: "/api/properties/rental/payments" },
  { page: "/properties/rentals", url: "/api/properties/rental/payments/scheduled" },
  { page: "/properties/net-position-details", url: "/api/stats/net-profit?stockAdjustments=1" },
];
/** Report only the reviewed requests for this run, not the application's total coverage. */
export function summarizePreparedPageReads({
  completed,
  attempted,
  known,
  partial,
}: {
  completed: number;
  attempted: number;
  known: number;
  partial: boolean;
}): { state: "ready" | "partial"; detail: string } {
  if (known === 0) return { state: "partial", detail: "No reviewed screen downloads were prepared for this company." };
  const deferred = known - attempted;
  if (deferred > 0) {
    return {
      state: "partial",
      detail: `Saved ${completed} of ${known} reviewed downloads. ${deferred} were outside this run's limit.`,
    };
  }
  if (partial || completed < known) {
    return { state: "partial", detail: "Some reads could not be saved; previous valid copies are retained." };
  }
  return { state: "ready", detail: "Reviewed screen downloads refreshed. Other screens may still need a connection." };
}

function validBusinessDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Reviewed defaults only. The Net Profit projection is one canonical,
 * active-company statement for the signed-in company's business day. Its
 * ordinary server-side finance checks remain authoritative; a denied request
 * is retained as unavailable and never replaced with a zero-valued report.
 */
export function offlineSeedReads(
  type: CompanyType,
  role?: string | null,
  businessDate?: string
): readonly OfflineSeedRead[] {
  if (hasRolePermission(role, "pos.terminal")) return type === "retail" ? RETAIL.filter((x) => x.page === "/retail/pos") : POS;
  switch (type) {
    case "erp": {
      if (!validBusinessDate(businessDate)) return ERP;
      const query = new URLSearchParams({ startDate: businessDate, endDate: businessDate });
      return [
        ...ERP,
        { page: "/net-profit-report", url: `/api/reports/net-profit-statement?${query}` },
        { page: "/vouchers", url: `/api/offline-reports/voucher-history?${query}` },
      ];
    }
    case "factory":
    case "factory_v2":
      return FACTORY;
    case "retail":
      return RETAIL;
    case "properties":
      return PROPERTIES;
    default:
      return [];
  }
}

/** Only allow previously observed filters on reviewed list/report endpoints.
 * Each replay retains its exact page, query and explicit header variant. */
const FILTER_KEYS = new Set([
  "page",
  "pagesize",
  "limit",
  "offset",
  "search",
  "q",
  "sort",
  "sortby",
  "sortorder",
  "order",
  "direction",
  "fromdate",
  "todate",
  "startdate",
  "enddate",
  "asof",
  "date",
  "year",
  "month",
  "status",
  "locationid",
  "categoryid",
  "stockgroupid",
  "supplierid",
  "customerid",
  "stockitemid",
  "groupid",
  "brand",
  "style",
  "color",
  "size",
  "stockadjustments",
  "reconcile",
  "type",
  "voucherType".toLowerCase(),
]);
const REPLAY_HEADER_NAMES = new Set([
  "accept",
  "x-client-date",
  "x-app-mode",
  "x-factory-page",
  "x-erp-page",
  "x-factory-catalog-language",
]);
export interface OfflineReadRecipe extends OfflineSeedRead {
  headers: [string, string][];
}
export function validateOfflineRecipe(value: unknown, seeds: readonly OfflineSeedRead[]): OfflineReadRecipe | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const [page, raw, headers] = value;
  if (
    typeof page !== "string" ||
    typeof raw !== "string" ||
    !raw.startsWith("/api/") ||
    raw.length > 4096 ||
    !Array.isArray(headers) ||
    headers.length > 8
  )
    return null;
  try {
    const url = new URL(raw, window.location.origin);
    if (
      url.origin !== window.location.origin ||
      url.hash ||
      url.pathname.includes("%") ||
      !seeds.some((seed) => seed.page === page && seed.url.split("?")[0] === url.pathname)
    )
      return null;
    let valid = true;
    url.searchParams.forEach((val, key) => {
      if (!FILTER_KEYS.has(key.toLowerCase()) || val.length > 512) valid = false;
    });
    if (!valid) return null;
    for (const header of headers) {
      if (
        !Array.isArray(header) ||
        header.length !== 2 ||
        typeof header[0] !== "string" ||
        typeof header[1] !== "string" ||
        !REPLAY_HEADER_NAMES.has(header[0]) ||
        header[1].length > 256
      )
        return null;
      if (header[0] === "x-factory-page" && header[1] !== page) return null;
      if (header[0] === "x-app-mode" && (header[1] !== "factory" || !page.startsWith("/factory/"))) return null;
    }
    if (
      page.startsWith("/factory/") &&
      (!headers.some(([k, v]) => k === "x-app-mode" && v === "factory") ||
        !headers.some(([k, v]) => k === "x-factory-page" && v === page))
    )
      return null;
    return { page, url: raw, headers };
  } catch {
    return null;
  }
}
