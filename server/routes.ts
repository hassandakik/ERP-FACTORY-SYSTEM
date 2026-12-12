import type { Express } from "express";
import type { Server } from "http";

import { registerAttendancePushRoutes } from "./routes/factory-attendance/attendancePushRoutes";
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
  // Machine endpoints use dedicated credentials, before human-session boundaries.
  registerStockTransferOrderWaApprovalWebhookRoutes(app);
  registerAttendancePushRoutes(app);
  registerTenantIsolationBoundary(app);
  registerOperationalVoucherRequestBoundary(app);
  registerVoucherPathPhase5to6Boundary(app);
  registerOperationalMonitoringRoutes(app);
  registerTrainingMediaRoutes(app);
  registerOfflineRoutes(app);
  registerSeasonalAppearanceRoutes(app);
  registerReportBuilderRoutes(app);
  return registerApplicationRoutes(app);
}
