// Extracted from ../routes/factory/factoryRoutes.ts
import type { Database } from "../db";
import type { RequestHandler } from "express";
import { hasLiveFinancialTripTx } from "../services/factory/dispatchTripFinancialGuards";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../services/security/activeCompanyPermissionContext";
import { isPrivilegedRole } from "../lib/privilegedRoles";

export function factoryMutationGuard(db: Database): RequestHandler {
  return async (req, res, next) => {
    // Phase 4: block legacy order/price/charge mutations while a signed truck
    // receivable is live. Dispatch lifecycle itself and the authorized
    // unshipped-bale reconciliation retain their dedicated transaction guards.
    // This runs before the existing administrative role gate, and uses the
    // already verified pinned Factory company.
    const order = guardedOrder(req);
    if (order) {
      try {
        const posted = await db.transaction((tx) => hasLiveFinancialTripTx(tx, order.companyId, order.orderId));
        if (posted) {
          return res.status(409).json({
            code: "POSTED_DISPATCH_LOCK",
            message:
              "This loading has financially posted trips. Reverse the trip accounting or complete the authorized combined-invoice workflow before changing the original order.",
          });
        }
      } catch (error) {
        return next(error);
      }
    }
    if (!requiresFactoryAdmin(req)) return next();

    try {
      const context = await getActiveCompanyPermissionContext(req);
      if (isPrivilegedRole(context.role)) return next();
      if (hasActiveOverride(req)) return next();
      return res.status(403).json({
        message: "Admin authorization required for this action.",
        requiresAdminOverride: true,
      });
    } catch (error) {
      if (error instanceof ActiveCompanyPermissionContextError) {
        return res.status(error.status).json({ message: error.message, code: error.code });
      }
      return next(error);
    }
  };
}
function buildScopedPricing(req: import("express").Request, suffix: string) {
  const statusTransition = req.method === "POST" && ["verify", "finalize-loading"].includes(suffix);
  // A posted earlier truck must not prevent new physical bales being scanned
  // into the still-open parent loading. The scan route enforces stock,
  // duplicate, proforma and order-status rules in its own transaction.
  const continuingLoadingScan = req.method === "POST" && suffix === "bales";
  // The per-bale delete handler validates posted-trip ownership and live
  // dispatch scans under the customer-order lock. Do not treat removing
  // an unshipped item as a rewrite of a financially posted trip.
  const continuingUnshippedRemoval = req.method === "DELETE" && /^bales\/\d+$/.test(suffix);
  // Pricing has its own order-locked transaction: only unposted bales can change.
  const scopedPricing =
    (req.method === "POST" && ["reprice", "reprice-production", "apply-proforma-prices"].includes(suffix)) ||
    (req.method === "PATCH" && suffix === "bales/reprice-article");
  return { statusTransition, continuingLoadingScan, continuingUnshippedRemoval, scopedPricing };
}

function buildScopedProformaLink({
  scopedProformaLink,
  scopedCustomerChange,
  dispatchOperation,
  priorityQueueOnly,
  readOnlyMetadata,
  statusTransition,
  continuingLoadingScan,
  continuingUnshippedRemoval,
}: {
  scopedProformaLink: boolean;
  scopedCustomerChange: boolean;
  dispatchOperation: boolean;
  priorityQueueOnly: boolean;
  readOnlyMetadata: boolean;
  statusTransition: boolean;
  continuingLoadingScan: boolean;
  continuingUnshippedRemoval: boolean;
}) {
  return (
    !scopedProformaLink &&
    !scopedCustomerChange &&
    !dispatchOperation &&
    !priorityQueueOnly &&
    !readOnlyMetadata &&
    !statusTransition &&
    !continuingLoadingScan &&
    !continuingUnshippedRemoval
  );
}

function needsPostedTripCheck(req: import("express").Request, suffix: string) {
  const dispatchOperation = suffix === "loading-dispatches" || suffix.startsWith("loading-dispatches/");
  // Changing the Priority Scan queue edits only its own configuration rows.
  // It cannot mutate posted truck bales, charges, or ledger vouchers.
  // Keep the route's own company/role checks and transaction locks active.
  const priorityQueueOnly = ["PUT", "DELETE"].includes(req.method) && suffix === "loading-list/priority-scan-config";
  const readOnlyMetadata = ["loading-note", "hidden"].includes(suffix);
  const { statusTransition, continuingLoadingScan, continuingUnshippedRemoval, scopedPricing } = buildScopedPricing(
    req,
    suffix
  );
  // This one customer change route owns an atomic reversal/repost under
  // the parent order lock. All other legacy mutations remain guarded.
  const scopedCustomerChange = req.method === "PATCH" && suffix === "change-customer";
  // Linking a proforma is reference-only, with its own order lock,
  // customer/capacity checks and signed reconciliation guard.
  const scopedProformaLink = req.method === "PATCH" && suffix === "link-proforma";
  return (
    buildScopedProformaLink({
      scopedProformaLink,
      scopedCustomerChange,
      dispatchOperation,
      priorityQueueOnly,
      readOnlyMetadata,
      statusTransition,
      continuingLoadingScan,
      continuingUnshippedRemoval,
    }) && !scopedPricing
  );
}
function guardedOrder(req: import("express").Request) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method) || !req.session?.userId) return null;
  const match = /^\/customer-orders\/(\d+)(?:\/(.*))?$/.exec(req.path);
  if (!match || !needsPostedTripCheck(req, match[2] || "")) return null;
  const companyId = Number(req.session.factoryCompanyId);
  const orderId = Number(match[1]);
  if (Number.isSafeInteger(companyId) && companyId > 0 && Number.isSafeInteger(orderId) && orderId > 0)
    return { companyId, orderId };
  return null;
}
function isScopedFactoryChange(req: import("express").Request) {
  if (req.method === "DELETE")
    return (
      /^\/bales\/\d+$/.test(req.path) ||
      /^\/invoice-loading-sessions\/\d+\/bales\/\d+$/.test(req.path) ||
      /^\/customer-orders\/\d+\/bales\/\d+$/.test(req.path) ||
      /^\/daily-bale-scans\/\d+$/.test(req.path) ||
      /^\/ground-scan-items(\/\d+)?$/.test(req.path)
    );
  return (
    req.method === "PATCH" &&
    (/^\/bales\/\d+\/assign-worker$/.test(req.path) ||
      req.path === "/bales/bulk-assign-worker" ||
      /^\/customer-orders\/\d+\/loading-note$/.test(req.path))
  );
}
function hasActiveOverride(req: import("express").Request) {
  const until = req.session?.factoryAdminOverrideUntil;
  return until && Date.now() < until;
}
function requiresFactoryAdmin(req: import("express").Request) {
  return ["PUT", "PATCH", "DELETE"].includes(req.method) && !!req.session?.userId && !isScopedFactoryChange(req);
}
