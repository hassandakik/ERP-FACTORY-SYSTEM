import type { Request, Response } from "express";
import type { ActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import type { EffectiveRouteAccess } from "./routeAccessManifest";

/**
 * Phase 2: mark business GETs that the verified user may save on this device.
 * This is an opt-in response header, NOT a permission or authentication grant.
 * The manifest boundary calls it only after its ordinary authorization checks.
 * No header is emitted for an unprepared client, a different company, or writes.
 */
const BUSINESS_ROOTS = new Set([
  "accounting", "accounts", "agent-accounts", "approvals", "bale-products", "bale-product-categories",
  "bales", "bales-by-location", "bale-transfers", "bank-accounts", "barcode", "business-alerts",
  "company-accounts", "container-sales", "container-tracking", "containers", "cost-centers",
  "credit-notes", "customers", "dashboard", "dashboard-account-selections", "dashboard-cash-accounts",
  "dashboard-payable-accounts", "daybook", "employee-groups", "employees", "erp", "exchange-rates",
  "factory", "financial", "fiscal-period", "fixed-assets", "freight-accounts", "golden-coast",
  "insurance", "inventory", "inventory-by-location", "ledger-accounts", "location-inventory",
  "location-price-groups", "locations", "lookup", "mix-batches", "offloads", "offload-item-search",
  "payroll", "pending-barcodes", "pos", "pos-transfer-detail", "pressing-batches", "production-bales",
  "production-raw-stock", "properties", "purchase-orders", "recurring-journals", "reports", "retail",
  "salary-advances", "salary-advance-deductions", "sales-report", "sp", "stats", "stock-adjustments",
  "stock-categories", "stock-grades", "stock-groups", "stock-group-archives", "stock-items",
  "stock-item-location-prices", "stock-query", "stock-transfers", "stock-transfer-order", "suppliers",
  "supplier-profit-check", "supplier-profit-reconciliation", "tickets", "tracking-defaults",
  "transporter-statement", "voucher-detail", "voucher-entries", "vouchers", "waste-dispatches", "worker-groups",
]);
// Security and live-service surfaces remain online, including nested Factory/Properties routes.
const DENIED_PATH = /(?:^|\/)(?:[^/]*(?:password|credential|secret|token|api[-_]?key|private[-_]?key|session|auth|permission|role|user[-_]?access|whatsapp|webhook|integration|screen[-_]?feed|notification|email|sms)[^/]*|users?|admin|developer|settings|config|audit[-_]?log|debug|files?|attachments?|uploads?|media|photos?|images?|(?:[^/]*[-_.])?(?:export|download|print|pdf|xlsx|zip)(?:[-_.][^/]*)?|refresh|sync|recalculate|repair|rebuild|generate|send|verify|check|copy-previous)(?:\/|$)/i;
const DENIED_QUERY = /password|credential|secret|token|api[-_]?key|authorization|session|signature|cookie|othercompany|sourcecompany|targetcompany|destinationcompany/i;

export function markOfflinePageRead(
  req: Request, res: Response, access: EffectiveRouteAccess, context: ActiveCompanyPermissionContext
): void {
  if (req.method !== "GET" || req.get("X-ERP-Offline-Read") !== "1") return;
  if (access.methodFallback || access.crossCompany.size !== 0 ||
      !["active-company", "pinned-company"].includes(access.companyScope)) return;
  // Pinned Factory/Properties can differ from the active ERP session. Never
  // label those responses with the wrong company's offline identity.
  if (context.companyId !== req.session?.currentCompanyId || context.userId !== req.session?.userId) return;
  if (req.path.startsWith("/api/factory/") && req.session.factoryCompanyId &&
      req.session.factoryCompanyId !== context.companyId) return;
  const path = req.path;
  if (!BUSINESS_ROOTS.has(path.split("/")[2] ?? "") || DENIED_PATH.test(path)) return;
  if (Object.keys(req.query ?? {}).some((key) => DENIED_QUERY.test(key))) return;
  res.setHeader("X-ERP-Offline-Read-Scope", `${context.companyId}:${encodeURIComponent(context.userId)}`);
}
