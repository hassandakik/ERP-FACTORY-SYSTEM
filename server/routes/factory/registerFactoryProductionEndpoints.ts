// Extracted from ./factoryRoutes.ts
import type { Express, RequestHandler } from "express";
import { registerFactoryDailyScanRoutes } from "./daily-scan/factoryDailyScanRoutes";
import { registerFactoryPressingMachineManagementRoutes } from "./factoryPressingMachineManagementRoutes";
import { registerFactoryPressingConfirmRoutes } from "./factoryPressingConfirmationRoutes";
import { registerFactoryPressingReportRoutes } from "./pressing-report/factoryPressingReportRoutes";
import { registerFactoryPressingCorrectionRoutes } from "./pressing-correction/factoryPressingCorrectionRoutes";
import { registerFactoryGroundScanRoutes } from "./ground-scan/factoryGroundScanRoutes";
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

export function registerFactoryProductionEndpoints(app: Express, requireAuth: RequestHandler) {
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
