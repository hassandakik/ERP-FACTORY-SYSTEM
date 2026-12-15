import type { Express } from "express";
import type { Server } from "http";
import { registerSharedRetailCatalog } from "./routes/sharedRetailCatalog";
import { registerReportBuilderRoutes } from "./routes/report-builder/reportBuilderRoutes";
import { registerApplicationRoutes } from "./routes/applicationRoutes";
import { registerOperationalMonitoringRoutes } from "./routes/admin/operationalMonitoringRoutes";
import { registerTrainingMediaRoutes } from "./routes/training-media/trainingMediaRoutes";
import { registerOfflineRoutes } from "./routes/offline/offlineRoutes";
import { registerSeasonalAppearanceRoutes } from "./routes/seasonalAppearanceRoutes";
import { registerTenantIsolationBoundary } from "./routes/tenantBoundaryRegistrar";
import { registerStockTransferOrderWaApprovalWebhookRoutes } from "./routes/stockTransferOrderWaApprovalWebhookRoutes";
import { registerOperationalVoucherRequestBoundary } from "./services/accounting/operational-voucher-request-boundary/operationalVoucherRequestBoundary";
import { registerVoucherPathPhase5to6Boundary } from "./services/accounting/voucher-pathto6-boundary/voucherPathto6Boundary";

export function registerRoutes(app: Express): Promise<Server> {
  // This machine-to-machine endpoint is authenticated by the webhook token, not by ERP browser cookies, tenant
  // roles or session CSRF, so its exact path is registered before the human-session request boundaries.
  registerStockTransferOrderWaApprovalWebhookRoutes(app);
  registerTenantIsolationBoundary(app);
  // Read-only guest requests use a signed company link and ignore ERP cookies.
  registerSharedRetailCatalog(app);
  registerOperationalVoucherRequestBoundary(app);
  registerVoucherPathPhase5to6Boundary(app);
  registerOperationalMonitoringRoutes(app);
  registerTrainingMediaRoutes(app);
  registerOfflineRoutes(app);
  registerSeasonalAppearanceRoutes(app);
  registerReportBuilderRoutes(app);
  return registerApplicationRoutes(app);
}
