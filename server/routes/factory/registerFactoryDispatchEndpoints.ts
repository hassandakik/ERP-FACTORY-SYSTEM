// Extracted from ./factoryRoutes.ts
import type { Express } from "express";
import { registerFactoryLoadingDispatchRoutes } from "./customer-orders/loading-dispatch/loadingDispatchRoutes";
import { registerFactoryLoadingDispatchScanRoutes } from "./customer-orders/loading-dispatch-scan/loadingDispatchScanRoutes";
import { registerFactoryLoadingDispatchComparisonRoutes } from "./customer-orders/loadingDispatchComparisonRoutes";
import { registerFactoryLoadingDispatchAllocationRoutes } from "./customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutes";
import { registerFactoryLoadingDispatchLifecycleRoutes } from "./customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleRoutes";
import { registerFactoryLoadingDispatchFinancialRoutes } from "./customer-orders/loading-dispatch-financial-charge/loadingDispatchFinancialChargeRoutes";
import { registerFactoryLoadingDispatchPostingRoutes } from "./customer-orders/loadingDispatchFinancialPostingRoutes";
import { registerFactoryLoadingDispatchPoExportRoutes } from "./customer-orders/loading-dispatch-po-export/loadingDispatchPoExportRoutes";
import { registerFactoryDispatchOrderReconciliationRoutes } from "./customer-orders/loading-dispatch-order-reconciliation/loadingDispatchOrderReconciliationRoutes";
import { registerFactoryDispatchCombinedInvoiceRoutes } from "./customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceRoutes";
import { registerFactoryDispatchOrderOverviewRoutes } from "./customer-orders/loading-dispatch-order-overview/loadingDispatchOrderOverviewRoutes";
import { registerFactoryDispatchReleaseReadinessRoutes } from "./customer-orders/loadingDispatchReleaseReadinessRoutes";
import { registerFactoryLoadingDispatchReportRoutes } from "./customer-orders/loading-dispatch-report/loadingDispatchReportRoutes";

export function registerFactoryDispatchEndpoints(app: Express) {
  // Dispatch API endpoints must be registered before the older Factory
  // routers: legacy broad routes must not consume /customer-orders/:id/
  // loading-dispatches and let the SPA HTML fallback masquerade as JSON.
  // Security middleware above already authorizes the Factory company, role,
  // access flags and tenant scope. Read-only GETs remain company-scoped.
  registerFactoryLoadingDispatchReportRoutes(app);
  registerFactoryLoadingDispatchLifecycleRoutes(app);
  registerFactoryLoadingDispatchFinancialRoutes(app);
  registerFactoryLoadingDispatchPostingRoutes(app);
  registerFactoryLoadingDispatchPoExportRoutes(app);
  registerFactoryDispatchOrderReconciliationRoutes(app);
  registerFactoryDispatchCombinedInvoiceRoutes(app);
  registerFactoryDispatchOrderOverviewRoutes(app);
  registerFactoryDispatchReleaseReadinessRoutes(app);
  registerFactoryLoadingDispatchAllocationRoutes(app);
  registerFactoryLoadingDispatchComparisonRoutes(app);
  registerFactoryLoadingDispatchScanRoutes(app);
  registerFactoryLoadingDispatchRoutes(app);
}
