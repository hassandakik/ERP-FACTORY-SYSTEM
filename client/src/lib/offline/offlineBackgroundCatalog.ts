import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { CompanyType } from "@/contracts/sessionContracts";
import { API_PATH_PREFIX, OFFLINE_API } from "@/lib/api/offlineEndpoints";

/** Reviewed business list/report GETs only. Never enumerate the route manifest
 * or replay arbitrary observed URLs: some GET routes trigger external actions.
 * Keep the actual screen path in the key and in Factory access headers. */
export interface OfflineSeedRead {
  page: string;
  url: string;
}

const ERP: OfflineSeedRead[] = [
  { page: "/inventory", url: OFFLINE_API.inventory },
  { page: "/inventory", url: OFFLINE_API.containers },
  { page: "/stock", url: OFFLINE_API.stockItemsLight },
  { page: "/stock", url: OFFLINE_API.stockGroups },
  { page: "/parties", url: OFFLINE_API.customers },
  { page: "/parties", url: OFFLINE_API.suppliers },
  { page: "/parties", url: OFFLINE_API.reports.customerBalances },
  { page: "/parties", url: OFFLINE_API.reports.supplierBalances },
  { page: "/accounts", url: OFFLINE_API.reports.accountBalances },
  { page: "/vouchers", url: OFFLINE_API.ledgerAccounts },
  { page: "/daybook", url: OFFLINE_API.daybook },
  { page: "/net-position-details", url: OFFLINE_API.netProfitStockAdjusted },
  { page: "/net-position-details", url: OFFLINE_API.netProfitStockReconciled },
  { page: "/tracking", url: OFFLINE_API.containers },
  { page: "/", url: OFFLINE_API.containers },
];
const POS: OfflineSeedRead[] = [
  { page: "/pos", url: OFFLINE_API.pos.drafts },
  { page: "/pos", url: OFFLINE_API.pos.priceList },
  { page: "/pos-price-list", url: OFFLINE_API.pos.priceList },
  { page: "/pos-containers", url: OFFLINE_API.pos.containersOtw },
];
const FACTORY: OfflineSeedRead[] = [
  { page: "/factory/containers", url: OFFLINE_API.factory.containers },
  { page: "/factory/suppliers", url: OFFLINE_API.factory.suppliers },
  { page: "/factory/suppliers", url: OFFLINE_API.factory.suppliersWithBalances },
  { page: "/factory/bale-products", url: OFFLINE_API.factory.baleProducts },
  { page: "/factory/bale-products", url: OFFLINE_API.factory.categories },
  { page: "/factory/raw-stock", url: OFFLINE_API.factory.rawStock },
  { page: "/factory/daybook", url: OFFLINE_API.factory.daybook },
  { page: "/factory/production-summary", url: OFFLINE_API.factory.productionSummary },
  { page: "/factory/monthly-production-matrix", url: OFFLINE_API.factory.monthlyProductionMatrix },
  { page: "/factory/net-position-details", url: OFFLINE_API.factory.netPosition },
  { page: "/factory/sales/loadings", url: OFFLINE_API.factory.customerOrders },
  { page: "/factory/contacts", url: OFFLINE_API.factory.customers },
  { page: "/factory/accounts", url: OFFLINE_API.ledgerAccounts },
];
const RETAIL: OfflineSeedRead[] = [
  { page: "/retail/inventory", url: OFFLINE_API.retail.brands },
  { page: "/retail/inventory", url: OFFLINE_API.retail.styles },
  { page: "/retail/inventory", url: OFFLINE_API.retail.productsPage },
  { page: "/retail/pos", url: OFFLINE_API.retail.products },
  { page: "/retail/pos", url: OFFLINE_API.pos.drafts },
];
const PROPERTIES: OfflineSeedRead[] = [
  { page: "/properties/accounts", url: OFFLINE_API.ledgerAccounts },
  { page: "/properties/vouchers", url: OFFLINE_API.vouchers },
  { page: "/properties/daybook", url: OFFLINE_API.daybook },
  { page: "/properties/containers", url: OFFLINE_API.containers },
  { page: "/properties/suppliers", url: OFFLINE_API.suppliers },
  { page: "/properties/rentals", url: OFFLINE_API.properties.rentalUnits },
  { page: "/properties/rentals", url: OFFLINE_API.properties.rentalPayments },
  { page: "/properties/rentals", url: OFFLINE_API.properties.scheduledRentalPayments },
  { page: "/properties/net-position-details", url: OFFLINE_API.netProfitStockAdjusted },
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
  if (hasRolePermission(role, "pos.terminal"))
    return type === "retail" ? RETAIL.filter((x) => x.page === "/retail/pos") : POS;
  switch (type) {
    case "erp": {
      if (!validBusinessDate(businessDate)) return ERP;
      const query = new URLSearchParams({ startDate: businessDate, endDate: businessDate });
      return [
        ...ERP,
        { page: "/net-profit-report", url: OFFLINE_API.netProfitStatementPage(query) },
        { page: "/vouchers", url: OFFLINE_API.reports.voucherHistoryPage(query) },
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
    !raw.startsWith(API_PATH_PREFIX) ||
    raw.length > 4096 ||
    !Array.isArray(headers) ||
    headers.length > 8
  )
    return null;
  try {
    const url = new URL(raw, window.location.origin);
    if (!validRecipeUrl(url, page, seeds)) return null;
    let valid = true;
    url.searchParams.forEach((val, key) => {
      if (!FILTER_KEYS.has(key.toLowerCase()) || val.length > 512) valid = false;
    });
    if (!valid) return null;
    if (!validRecipeHeaders(headers, page)) return null;
    return { page, url: raw, headers };
  } catch {
    return null;
  }
}

function validRecipeHeaders(headers: unknown[], page: string): headers is [string, string][] {
  for (const header of headers) {
    if (!validReplayHeader(header)) return false;
    if (header[0] === "x-factory-page" && header[1] !== page) return false;
    if (header[0] === "x-app-mode" && (header[1] !== "factory" || !page.startsWith("/factory/"))) return false;
  }
  if (!matchesFactoryHeaderScope(headers, page)) return false;
  return true;
}

function validReplayHeader(header: unknown): header is [string, string] {
  return !(
    !Array.isArray(header) ||
    header.length !== 2 ||
    typeof header[0] !== "string" ||
    typeof header[1] !== "string" ||
    !REPLAY_HEADER_NAMES.has(header[0]) ||
    header[1].length > 256
  );
}

function validRecipeUrl(url: URL, page: string, seeds: readonly OfflineSeedRead[]) {
  return !(
    url.origin !== window.location.origin ||
    url.hash ||
    url.pathname.includes("%") ||
    !seeds.some((seed) => seed.page === page && seed.url.split("?")[0] === url.pathname)
  );
}

function matchesFactoryHeaderScope(headers: unknown[], page: string) {
  return !(
    page.startsWith("/factory/") &&
    (!headers.some((header) => Array.isArray(header) && header[0] === "x-app-mode" && header[1] === "factory") ||
      !headers.some((header) => Array.isArray(header) && header[0] === "x-factory-page" && header[1] === page))
  );
}
