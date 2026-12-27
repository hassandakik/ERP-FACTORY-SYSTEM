// Extracted from ./factoryStaffTrackingRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { registerProductionTargetBonusCoreRoutes } from "./productionTargetBonusCoreRoutes";
import { registerProductionTargetBonusCategoryRateRoutes } from "./productionTargetBonusCategoryRateRoutes";
import { registerProductionTargetBonusWeeklyMethodRoutes } from "./productionTargetBonusWeeklyMethodRoutes";
import { registerProductionTargetBonusWeeklyPreviewRoutes } from "./productionTargetBonusWeeklyPreviewRoutes";
import { registerProductionTargetBonusWeeklyReviewRoutes } from "./productionTargetBonusWeeklyReviewRoutes";
import { registerProductionTargetBonusWeeklyPaymentRoutes } from "./productionTargetBonusWeeklyPaymentRoutes";
import { registerProductionTargetBonusWeeklyReconciliationRoutes } from "./productionTargetBonusWeeklyReconciliationRoutes";
import { registerProductionBonusCategoryEvidenceRoutes } from "./productionBonusCategoryEvidenceRoutes";
import { registerProductionBonusCategoryReviewRoutes } from "./productionBonusCategoryReviewRoutes";
import { registerProductionBonusCheckoutRoutes } from "./productionBonusCheckoutRoutes";
import { factoryStaffTrackingMessages } from "../../../i18n/factoryStaffTrackingMessages";
import { sendHttpError } from "../../../lib/httpHandlers";
import { loadProductionTargetDefaults } from "../../../services/factory/productionTargetDefaults";
import { canAccessTrackingPage, getFactoryCompanyId } from "./factoryStaffTrackingQueries";
import { ISO_DATE } from "../../../services/factory/staff-tracking/factoryStaffTrackingQueries";
import { loadStaffTrackingPage } from "./loadStaffTrackingPage";
import { buildStaffTrackingWorkerRow, loadWorkerRowContext } from "./staffTrackingWorkerRows";

export function registerStaffTrackingReadRoutes(app: Express) {
  registerProductionTargetBonusCoreRoutes(app);
  registerProductionTargetBonusCategoryRateRoutes(app);
  registerProductionTargetBonusWeeklyMethodRoutes(app);
  registerProductionTargetBonusWeeklyPreviewRoutes(app);
  registerProductionTargetBonusWeeklyReviewRoutes(app);
  registerProductionTargetBonusWeeklyPaymentRoutes(app);
  registerProductionTargetBonusWeeklyReconciliationRoutes(app);
  registerProductionBonusCategoryEvidenceRoutes(app);
  registerProductionBonusCategoryReviewRoutes(app);
  registerProductionBonusCheckoutRoutes(app);
  app.get("/api/factory/staff-tracking", requireAuth, async (req: Request, res: Response) => {
    try {
      const staffTrackingPage = await loadStaffTrackingPage(req, res);
      if (staffTrackingPage.done) return staffTrackingPage.value;
      const { query, closure, finalized, includedWorkers } = staffTrackingPage;

      const context = await loadWorkerRowContext(staffTrackingPage);
      const workerRows = includedWorkers.map((worker) => buildStaffTrackingWorkerRow(context, worker));

      res.json({
        page: query.page,
        periodType: query.periodType,
        periodStart: query.periodStart,
        periodEnd: query.periodEnd,
        finalized,
        finalizedAt: closure?.endedAt ?? null,
        rows: workerRows,
      });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.get(
    "/api/factory/staff-tracking/production-target-defaults",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return res.status(400).json({ message: factoryStaffTrackingMessages.noFactoryCompany });
        if (!(await canAccessTrackingPage(req, companyId, "production"))) {
          return res.status(403).json({ message: factoryStaffTrackingMessages.forbiddenTab });
        }

        const asOf = String(req.query.asOf || "");
        if (!ISO_DATE.test(asOf)) {
          return res.status(400).json({ message: factoryStaffTrackingMessages.invalidPeriod });
        }

        const defaults = await loadProductionTargetDefaults(companyId, asOf);
        res.json({
          asOf,
          targets: [...defaults.entries()].map(([workerId, defaultsForWorker]) => ({
            workerId,
            category: defaultsForWorker.category,
            targetBales: defaultsForWorker.targetBales,
          })),
        });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
