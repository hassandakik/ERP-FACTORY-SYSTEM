import type { Database } from "../../db";
import type { Express, RequestHandler } from "express";
import { registerFactoryStockRoutes } from "./stock";
import { registerFactorySuppliersRoutes } from "./suppliers/factorySuppliersRoutes";
import { registerFactoryBilingualCatalogRoutes } from "./bilingual-catalog/factoryBilingualCatalogRoutes";
import { registerFactoryBilingualSnapshotRoutes } from "./bilingual-snapshot/factoryBilingualSnapshotRoutes";
import { registerFactoryFrenchTranslationRoutes } from "./french-translation/factoryFrenchTranslationRoutes";
import { registerFactoryProductsRoutes } from "./products";
import { registerFactoryContainersRoutes } from "./containers";
import { registerFactoryBalesRoutes } from "./bales";
import { registerFactoryMasterBaleRoutes } from "./master-bale/masterBaleRoutes";
import { registerFactoryCustomersRoutes } from "./customers-core";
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
import { hasLiveFinancialTripTx } from "../../services/factory/dispatchTripFinancialGuards";
import { registerFactoryLoadingDispatchReportRoutes } from "./customer-orders/loading-dispatch-report/loadingDispatchReportRoutes";
import { registerFactoryContainerReadAccessRoutes } from "./factoryContainerReadAccessRoutes";
import { registerFactoryDocsUsersRoutes } from "./docs-users";
import { registerFactoryEmployeesPosRoutes } from "./factoryEmployeesPosRoutes";
import { registerFactoryTransporterRoutes } from "./transporter/factoryTransporterRoutes";
import { registerFactoryStockAllocationV2Routes } from "./stock-allocation-v2/factoryStockAllocationV2Routes";
import { registerFactoryStockAllocationV5Routes } from "./stock-allocation-v5";
import { registerFactoryShippingContainerRoutes } from "./shipping-containers";
import { registerFactoryDailyScanRoutes } from "./daily-scan/factoryDailyScanRoutes";
import { registerFactoryPressingMachineManagementRoutes } from "./factoryPressingMachineManagementRoutes";
import { registerFactoryPressingConfirmRoutes } from "./factoryPressingConfirmationRoutes";
import { registerFactoryPressingReportRoutes } from "./pressing-report/factoryPressingReportRoutes";
import { registerFactoryPressingCorrectionRoutes } from "./pressing-correction/factoryPressingCorrectionRoutes";
import { registerFactoryGroundScanRoutes } from "./ground-scan/factoryGroundScanRoutes";
import { registerFactoryContainerTrackingRoutes } from "./factoryContainerTrackingRoutes";
import { registerEndProductionRoutes } from "./endProductionRoutes";
import { registerProductionPlannerRoutes } from "./production-planner/factoryProductionPlannerRoutes";
import { registerProductionPositionPlannerRoutes } from "./production-position-planner/productionPositionPlannerRoutes";
import { registerFactoryContactRoutes } from "./factoryContactRoutes";
import { registerFactoryStaffTrackingRoutes } from "./staff-tracking/factoryStaffTrackingRoutes";
import { registerFactoryTargetBonusPaymentRoutes } from "./factoryTargetBonusPaymentRoutes";
import { registerFactoryProductionTargetBonusReportRoutes } from "./factoryProductionTargetBonusReportRoutes";
import { loadProductionTargetBonusHistory } from "../../services/factory/productionTargetBonusReportAdapter";
import { registerFactoryProductionWorkerLinkRoutes } from "./factoryProductionWorkerLinkRoutes";
import { registerFactoryTargetBonusRoutes } from "./target-bonus/factoryTargetBonusRoutes";
import { registerPerformanceReadMicrocache } from "../performance/readMicrocache";
import { registerFactoryDaybookPaginationRoutes } from "./pagination/factoryDaybookPaginationRoutes";
import { registerFactoryStockEntryHistoryPaginationRoutes } from "./factoryStockEntryHistoryPaginationRoutes";
import { registerFactoryStockAllocationV5PaginationRoutes } from "./stock-allocation-v5-pagination/factoryStockAllocationV5PaginationRoutes";
import { registerCentralFactoryPayrollGenerationRoute } from "../payroll/centralFactoryPayrollGenerationRoute";
import { registerCentralGlobalTransactionRoutes } from "../global/centralGlobalTransactionRoutes";
import { createContainerDocumentDownloadHandler } from "../../services/security/protectedAssetDownloadAdapter";
import { operationalBandwidthCompactResponse } from "../../middleware/operationalBandwidthCompactResponse";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../../services/security/activeCompanyPermissionContext";
import { isPrivilegedRole } from "../../lib/privilegedRoles";

export function registerFactoryRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  // Negotiated wire compaction runs after security gates but before the legacy
  // route handlers. It changes only serialized response bytes; route code still
  // sees and produces its existing business objects.
  app.use(operationalBandwidthCompactResponse);
  registerCentralGlobalTransactionRoutes(app, requireAuth);
  registerPerformanceReadMicrocache(app);

  app.use("/api/factory", async (req, res: import("express").Response, next) => {
    // Phase 4: block legacy order/price/charge mutations while a signed truck
    // receivable is live. Dispatch lifecycle itself and the authorized
    // unshipped-bale reconciliation retain their dedicated transaction guards.
    // This runs before the existing administrative role gate, and uses the
    // already verified pinned Factory company.
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && req.session?.userId) {
      const match = /^\/customer-orders\/(\d+)(?:\/(.*))?$/.exec(req.path);
      if (match) {
        const suffix = match[2] || "";
        const dispatchOperation = suffix === "loading-dispatches" || suffix.startsWith("loading-dispatches/");
        // Changing the Priority Scan queue edits only its own configuration rows.
        // It cannot mutate posted truck bales, charges, or ledger vouchers.
        // Keep the route's own company/role checks and transaction locks active.
        const priorityQueueOnly =
          ["PUT", "DELETE"].includes(req.method) && suffix === "loading-list/priority-scan-config";
        const readOnlyMetadata = ["loading-note", "hidden"].includes(suffix);
        const { statusTransition, continuingLoadingScan, continuingUnshippedRemoval, scopedPricing } =
          buildScopedPricing(req, suffix);
        // This one customer change route owns an atomic reversal/repost under
        // the parent order lock. All other legacy mutations remain guarded.
        const scopedCustomerChange = req.method === "PATCH" && suffix === "change-customer";
        // Linking a proforma is reference-only, with its own order lock,
        // customer/capacity checks and signed reconciliation guard.
        const scopedProformaLink = req.method === "PATCH" && suffix === "link-proforma";
        if (
          buildScopedProformaLink({
            scopedProformaLink,
            scopedCustomerChange,
            dispatchOperation,
            priorityQueueOnly,
            readOnlyMetadata,
            statusTransition,
            continuingLoadingScan,
            continuingUnshippedRemoval,
          }) &&
          !scopedPricing
        ) {
          const companyId = Number(req.session.factoryCompanyId);
          const orderId = Number(match[1]);
          if (Number.isSafeInteger(companyId) && companyId > 0 && Number.isSafeInteger(orderId) && orderId > 0) {
            try {
              const posted = await db.transaction((tx) => hasLiveFinancialTripTx(tx, companyId, orderId));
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
        }
      }
    }
    if (!["PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    if (!req.session?.userId) return next();
    // An administrator may explicitly delegate an exact, handler-reviewed
    // operational deletion through a shared type. The manifest boundary set
    // this flag only after checking that company's current assignment; the
    // handler rechecks the grant and record age inside its transaction.
    if (req.method === "DELETE" && req.customVerifiedDelete === true) return next();
    if (req.method === "DELETE" && /^\/bales\/\d+$/.test(req.path)) return next();
    if (req.method === "DELETE" && /^\/invoice-loading-sessions\/\d+\/bales\/\d+$/.test(req.path)) return next();
    if (req.method === "DELETE" && /^\/customer-orders\/\d+\/bales\/\d+$/.test(req.path)) return next();
    if (req.method === "DELETE" && /^\/daily-bale-scans\/\d+$/.test(req.path)) return next();
    if (req.method === "DELETE" && /^\/ground-scan-items(\/\d+)?$/.test(req.path)) return next();
    if (req.method === "PATCH" && /^\/bales\/\d+\/assign-worker$/.test(req.path)) return next();
    if (req.method === "PATCH" && req.path === "/bales/bulk-assign-worker") return next();
    if (req.method === "PATCH" && /^\/customer-orders\/\d+\/loading-note$/.test(req.path)) return next();

    try {
      const context = await getActiveCompanyPermissionContext(req);
      if (isPrivilegedRole(context.role)) return next();
      const overrideUntil = req.session?.factoryAdminOverrideUntil;
      if (overrideUntil && Date.now() < overrideUntil) return next();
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
  });

  app.get("/api/factory/uploads/:folder/:filename", requireAuth, createContainerDocumentDownloadHandler(db));

  registerFactoryDaybookPaginationRoutes(app);
  registerFactoryStockEntryHistoryPaginationRoutes(app);
  registerFactoryStockAllocationV5PaginationRoutes(app);
  registerCentralFactoryPayrollGenerationRoute(app, requireAuth);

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

  registerFactoryStockRoutes(app);
  registerFactorySuppliersRoutes(app);
  registerFactoryBilingualSnapshotRoutes(app);
  registerFactoryBilingualCatalogRoutes(app);
  registerFactoryFrenchTranslationRoutes(app);
  registerFactoryProductsRoutes(app);
  registerFactoryContainerTrackingRoutes(app);
  registerFactoryContainersRoutes(app);
  registerFactoryBalesRoutes(app);
  registerFactoryMasterBaleRoutes(app);
  registerFactoryCustomersRoutes(app);
  registerFactoryContainerReadAccessRoutes(app);
  registerFactoryDocsUsersRoutes(app);
  registerFactoryEmployeesPosRoutes(app);
  registerFactoryTransporterRoutes(app);
  registerFactoryStockAllocationV2Routes(app);
  registerFactoryStockAllocationV5Routes(app);
  registerFactoryShippingContainerRoutes(app);
  registerFactoryDailyScanRoutes(app);
  registerFactoryPressingMachineManagementRoutes(app);
  registerFactoryPressingConfirmRoutes(app);
  registerFactoryPressingReportRoutes(app);
  registerFactoryPressingCorrectionRoutes(app);
  registerFactoryGroundScanRoutes(app);
  registerEndProductionRoutes(app, requireAuth);
  registerProductionPlannerRoutes(app);
  registerProductionPositionPlannerRoutes(app);
  registerFactoryContactRoutes(app);
  registerFactoryStaffTrackingRoutes(app);
  registerFactoryTargetBonusPaymentRoutes(app);
  registerFactoryProductionWorkerLinkRoutes(app);
  registerFactoryTargetBonusRoutes(app);
  registerFactoryProductionTargetBonusReportRoutes(app, loadProductionTargetBonusHistory);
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
