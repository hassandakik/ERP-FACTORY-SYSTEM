import { registerAttendancePushRoutes } from "./factory-attendance/attendancePushRoutes";
import type { Express } from "express";
import { registerSharedRetailCatalog } from "./sharedRetailCatalog";
import { registerStockTransferOrderWaApprovalWebhookRoutes } from "./stockTransferOrderWaApprovalWebhookRoutes";
import { systemAvailabilityBoundary } from "../middleware/systemAvailabilityBoundary";
import { registerSystemAvailabilityRoutes } from "./admin/systemAvailabilityRoutes";
import { registerTenantIsolationBoundary } from "./tenantBoundaryRegistrar";

/**
 * The first routes and boundaries on every request, in this order: the
 * token-authenticated webhook, device-authenticated attendance, the tenant isolation boundary, and the
 * signed-link guest catalog.
 */
export function registerRequestEntryRoutes(app: Express): void {
  // This machine-to-machine endpoint must be authenticated by the webhook
  // token, not by ERP browser cookies, tenant roles or session CSRF.
  // Register its exact path before human-session request boundaries.
  registerStockTransferOrderWaApprovalWebhookRoutes(app);
  registerAttendancePushRoutes(app);
  app.use(systemAvailabilityBoundary);
  registerTenantIsolationBoundary(app);
  registerSystemAvailabilityRoutes(app);
  // Guest catalog requests use a signed company link and ignore ERP cookies.
  registerSharedRetailCatalog(app);
}
