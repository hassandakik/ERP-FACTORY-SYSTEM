import type { Request, Response } from "express";
import type { ActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import type { EffectiveRouteAccess } from "./routeAccessManifest";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

/**
 * Phase 2: mark business GETs that the verified user may save on this device.
 * This is an opt-in response header, NOT a permission or authentication grant.
 * The manifest boundary calls it only after its ordinary authorization checks.
 * No header is emitted for an unprepared client, a different company, or writes.
 */
const BUSINESS_ROOTS = new Set([
  "accounting",
  "accounts",
  "agent-accounts",
  "approvals",
  "bale-products",
  "bale-product-categories",
  "bales",
  "bales-by-location",
  "bale-transfers",
  "bank-accounts",
  "barcode",
  "business-alerts",
  "company-accounts",
  "container-sales",
  "container-tracking",
  "containers",
  "cost-centers",
  "credit-notes",
  "customers",
  "dashboard",
  "dashboard-account-selections",
  "dashboard-cash-accounts",
  "dashboard-payable-accounts",
  "daybook",
  "employee-groups",
  "employees",
  "erp",
  "exchange-rates",
  "factory",
  "financial",
  "fiscal-period",
  "fixed-assets",
  "freight-accounts",
  "golden-coast",
  "insurance",
  "inventory",
  "inventory-by-location",
  "ledger-accounts",
  "location-inventory",
  "location-price-groups",
  "locations",
  "lookup",
  "mix-batches",
  "offloads",
  "offload-item-search",
  "offline-reports",
  "payroll",
  "pending-barcodes",
  "pos",
  "pos-transfer-detail",
  "pressing-batches",
  "production-bales",
  "production-raw-stock",
  "properties",
  "purchase-orders",
  "recurring-journals",
  "reports",
  "retail",
  "salary-advances",
  "salary-advance-deductions",
  "sales-report",
  "sp",
  "stats",
  "stock-adjustments",
  "stock-categories",
  "stock-grades",
  "stock-groups",
  "stock-group-archives",
  "stock-items",
  "stock-item-location-prices",
  "stock-query",
  "stock-transfers",
  "stock-transfer-order",
  "suppliers",
  "supplier-profit-check",
  "supplier-profit-reconciliation",
  "tickets",
  "tracking-defaults",
  "transporter-statement",
  "voucher-detail",
  "voucher-entries",
  "vouchers",
  "waste-dispatches",
  "worker-groups",
]);
// Security and live-service surfaces remain online, including nested Factory/Properties routes.
const DENIED_PATH =
  /(?:^|\/)(?:[^/]*(?:password|credential|secret|token|api[-_]?key|private[-_]?key|session|auth|permission|role|user[-_]?access|whatsapp|webhook|integration|screen[-_]?feed|notification|email|sms)[^/]*|users?|admin|developer|settings|config|audit[-_]?log|debug|files?|attachments?|uploads?|media|photos?|images?|(?:[^/]*[-_.])?(?:export|download|print|pdf|xlsx|zip)(?:[-_.][^/]*)?|refresh|sync|recalculate|repair|rebuild|generate|send|verify|check|copy-previous)(?:\/|$)/i;
const DENIED_QUERY =
  /password|credential|secret|token|api[-_]?key|authorization|session|signature|cookie|othercompany|sourcecompany|targetcompany|destinationcompany/i;

// The original prepared-read generation is separate from the expanded page cache.
const CORE_READ_PATHS = new Set([
  "/api/company-settings",
  "/api/my-erp-pages",
  "/api/exchange-rates",
  "/api/locations",
  "/api/ledger-accounts",
  "/api/suppliers",
  "/api/customers",
  "/api/stock-items/light",
  "/api/inventory",
  "/api/pos/drafts",
  "/api/bale-products",
  "/api/employees",
  "/api/factory/suppliers",
  "/api/factory/categories",
  "/api/factory/bale-products",
  "/api/factory/containers",
  "/api/factory/raw-stock",
  "/api/factory/suppliers/with-balances",
  "/api/factory/daybook",
  "/api/factory/fx-rates",
]);

// Strict custom data reads are online-only; no reusable offline authorization.
function isOfflinePolicyEnabled(req: Request): boolean {
  return process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED === "1" && !req.customStrictRead;
}

export function markOfflinePageRead(
  req: Request,
  res: Response,
  access: EffectiveRouteAccess,
  context: ActiveCompanyPermissionContext
): void {
  if (!isOfflinePolicyEnabled(req)) return;
  const pageRequested = req.get("X-ERP-Offline-Read") === "1";
  const coreRequested = req.get("X-ERP-Offline-Core-Read") === "1";
  if (req.method !== "GET" || (!pageRequested && !coreRequested)) return;
  if (!isOfflineIdentityScoped(req, access, context)) return;
  const path = req.path;
  if (coreRequested) markCoreRead(req, res, context);
  if (!pageRequested) return;
  if (!BUSINESS_ROOTS.has(path.split("/")[2] ?? "") || DENIED_PATH.test(path)) return;
  if (Object.keys(req.query ?? {}).some((key) => DENIED_QUERY.test(key))) return;
  // POS customer balances are company-wide rather than location-scoped. A
  // location-bound terminal may view them online when explicitly enabled, but
  // must not persist that wider directory for disconnected use. Non-terminal
  // actors still need the endpoint's ordinary live permission checks above.
  if (path === "/api/pos/customers" && hasRolePermission(context.role, "pos.terminal")) return;
  res.setHeader("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("X-ERP-Offline-Read");
  res.setHeader("X-ERP-Offline-Read-Scope", `${context.companyId}:${encodeURIComponent(context.userId)}`);
}

function markCoreRead(req: Request, res: Response, context: ActiveCompanyPermissionContext) {
  const path = req.path;
  if (
    CORE_READ_PATHS.has(path) &&
    Object.entries(req.query ?? {}).every(
      ([key, value]) =>
        ["page", "pageSize", "limit"].includes(key) && typeof value === "string" && /^[1-9][0-9]{0,6}$/.test(value)
    )
  ) {
    res.setHeader("Cache-Control", "private, no-store");
    res.vary("Cookie");
    res.vary("X-ERP-Offline-Core-Read");
    res.setHeader("X-ERP-Offline-Core-Scope", `${context.companyId}:${encodeURIComponent(context.userId)}`);
  }
}

function isOfflineIdentityScoped(
  req: Request,
  access: EffectiveRouteAccess,
  context: ActiveCompanyPermissionContext
): boolean {
  if (
    access.methodFallback ||
    access.crossCompany.size !== 0 ||
    !["active-company", "pinned-company"].includes(access.companyScope)
  )
    return false;
  // Pinned Factory/Properties can differ from the active ERP session. Never
  // label those responses with the wrong company's offline identity.
  if (context.companyId !== req.session?.currentCompanyId || context.userId !== req.session?.userId) return false;
  if (
    req.path.startsWith("/api/factory/") &&
    req.session.factoryCompanyId &&
    req.session.factoryCompanyId !== context.companyId
  )
    return false;
  return true;
}
