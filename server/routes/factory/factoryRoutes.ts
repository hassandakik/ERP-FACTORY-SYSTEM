import { registerFactoryDispatchEndpoints } from "./registerFactoryDispatchEndpoints";
import { registerFactoryInventoryEndpoints } from "./registerFactoryInventoryEndpoints";
import { registerFactoryProductionEndpoints } from "./registerFactoryProductionEndpoints";
import { factoryMutationGuard } from "../../middleware/factoryMutationGuard";
import type { Database } from "../../db";
import type { Express, RequestHandler } from "express";
import { registerPerformanceReadMicrocache } from "../performance/readMicrocache";
import { registerFactoryDaybookPaginationRoutes } from "./pagination/factoryDaybookPaginationRoutes";
import { registerFactoryStockEntryHistoryPaginationRoutes } from "./factoryStockEntryHistoryPaginationRoutes";
import { registerFactoryStockAllocationV5PaginationRoutes } from "./stock-allocation-v5-pagination/factoryStockAllocationV5PaginationRoutes";
import { registerCentralFactoryPayrollGenerationRoute } from "../payroll/centralFactoryPayrollGenerationRoute";
import { registerCentralGlobalTransactionRoutes } from "../global/centralGlobalTransactionRoutes";
import { createContainerDocumentDownloadHandler } from "../../services/security/protectedAssetDownloadAdapter";
import { operationalBandwidthCompactResponse } from "../../middleware/operationalBandwidthCompactResponse";

export function registerFactoryRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  // Negotiated wire compaction runs after security gates but before the legacy
  // route handlers. It changes only serialized response bytes; route code still
  // sees and produces its existing business objects.
  app.use(operationalBandwidthCompactResponse);
  registerCentralGlobalTransactionRoutes(app, requireAuth);
  registerPerformanceReadMicrocache(app);

  app.use("/api/factory", factoryMutationGuard(db));

  app.get("/api/factory/uploads/:folder/:filename", requireAuth, createContainerDocumentDownloadHandler(db));

  registerFactoryDaybookPaginationRoutes(app);
  registerFactoryStockEntryHistoryPaginationRoutes(app);
  registerFactoryStockAllocationV5PaginationRoutes(app);
  registerCentralFactoryPayrollGenerationRoute(app, requireAuth);

  registerFactoryDispatchEndpoints(app);

  registerFactoryInventoryEndpoints(app);
  registerFactoryProductionEndpoints(app, requireAuth);
}
