// Extracted from ./factoryStaffTrackingRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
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
import { factoryStaffTrackingMessages } from "../../i18n/factoryStaffTrackingMessages";
import { getErrorMessage } from "../../lib/httpHandlers";
import { factoryAttendance } from "@shared/schema";
import {
  loadProductionTargetDefaults,
  type ProductionTargetDefault,
} from "../../services/factory/productionTargetDefaults";
import { isNew, type TrackingStatus } from "./factoryStaffTrackingValueHelpers";
import {
  canAccessTrackingPage,
  getFactoryCompanyId,
  ISO_DATE,
  loadPreviousDailyCarry,
  loadProducedByWorker,
} from "./factoryStaffTrackingQueries";
import { handleGetFactoryStaffTrackingStep1 } from "./handleGetFactoryStaffTrackingStep1";

export function registerFactoryStaffTrackingRoutesPart1(app: Express) {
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
      const step1Result = await handleGetFactoryStaffTrackingStep1(req, res);
      if (step1Result.done) return step1Result.value;
      const {
        companyId,
        query,
        closure,
        finalized,
        savedMap,
        workerGroupNames,
        productionLinkByWorker,
        includedWorkers,
      } = step1Result;

      const workerAttendance = new Map<number, string>();
      if (query.periodType === "daily") {
        const workerIds = includedWorkers.map((worker) => worker.id);
        if (workerIds.length > 0) {
          const rows = await db
            .select({ workerId: factoryAttendance.workerId, status: factoryAttendance.status })
            .from(factoryAttendance)
            .where(
              and(
                eq(factoryAttendance.companyId, companyId),
                eq(factoryAttendance.attendanceDate, query.periodStart),
                inArray(factoryAttendance.workerId, workerIds)
              )
            );
          rows.forEach((row) => workerAttendance.set(row.workerId, row.status));
        }
      }

      let producedByWorker = new Map<number, number>();
      if (query.page === "production" && !finalized) {
        const carryFrom =
          query.periodType === "daily" ? await loadPreviousDailyCarry(companyId, query.periodStart) : null;
        producedByWorker = await loadProducedByWorker(
          companyId,
          query.periodStart,
          query.periodEnd,
          includedWorkers.map((worker) => worker.id),
          carryFrom
        );
      }

      // Daily defaults are the template for every open production day. A saved
      // tracking row only replaces category or target when Edit Targets explicitly
      // marked that field as a day-specific override.
      const productionTargetDefaults =
        query.page === "production" && query.periodType === "daily" && !finalized
          ? await loadProductionTargetDefaults(companyId, query.periodStart)
          : new Map<number, ProductionTargetDefault>();

      const workerRows = includedWorkers.map((worker) => {
        const savedRow = savedMap.get(`worker:${worker.id}`);
        const attendanceStatus = workerAttendance.get(worker.id);
        const defaultStatus: TrackingStatus = isNew(worker.dateJoined, query.periodStart, query.periodEnd)
          ? "New"
          : attendanceStatus === "Absent"
            ? "Absent"
            : "Present";
        const currentGroupName =
          query.page === "attendance" ? "All Workers" : (workerGroupNames.get(worker.id)?.[0] ?? "");
        const groupName = finalized ? (savedRow?.groupName ?? currentGroupName) : currentGroupName;
        const savedTargetBales =
          savedRow?.targetBales === null || savedRow?.targetBales === undefined ? null : Number(savedRow.targetBales);
        const productionDefault =
          query.page === "production" && query.periodType === "daily" && !finalized
            ? productionTargetDefaults.get(worker.id)
            : undefined;
        const defaultCategory = productionDefault?.category ?? worker.position ?? worker.department ?? "";
        const categoryOverridden =
          query.page === "production" &&
          query.periodType === "daily" &&
          !finalized &&
          savedRow?.categoryOverridden === true;
        const category = finalized
          ? (savedRow?.category ?? worker.position ?? worker.department ?? "")
          : query.page === "production" && query.periodType === "daily"
            ? categoryOverridden
              ? (savedRow?.category ?? "")
              : defaultCategory
            : (savedRow?.category ?? worker.position ?? worker.department ?? "");
        const defaultTargetBales =
          query.page === "production" && query.periodType === "daily" && !finalized
            ? (productionDefault?.targetBales ?? null)
            : null;
        const productionLink = productionLinkByWorker.get(worker.id);
        const targetBalesOverridden =
          query.page === "production" &&
          query.periodType === "daily" &&
          !finalized &&
          savedRow?.targetBalesOverridden === true;
        const targetBales = finalized
          ? savedTargetBales
          : query.page === "production" && query.periodType === "daily"
            ? targetBalesOverridden
              ? savedTargetBales
              : defaultTargetBales
            : savedTargetBales;
        const linkedProducedBales =
          productionLink && query.page === "production" && !finalized
            ? productionLink.members.reduce((sum, member) => sum + (producedByWorker.get(member.workerId) ?? 0), 0)
            : null;

        return {
          personType: "worker" as const,
          personId: worker.id,
          name: worker.fullName,
          code: worker.employeeCode,
          groupName,
          category,
          defaultCategory,
          categoryOverridden,
          targetBales,
          defaultTargetBales,
          targetBalesOverridden,
          producedBales:
            query.page === "production"
              ? finalized
                ? Number(savedRow?.producedBales ?? 0)
                : (linkedProducedBales ?? producedByWorker.get(worker.id) ?? 0)
              : savedRow?.producedBales === null || savedRow?.producedBales === undefined
                ? null
                : Number(savedRow.producedBales),
          status: query.page === "production" && !finalized ? defaultStatus : (savedRow?.status ?? defaultStatus),
          notes: savedRow?.notes ?? "",
          active: worker.active,
          linkGroupId: productionLink?.id ?? null,
          linkedWorkerIds: productionLink?.members.map((member) => member.workerId) ?? [],
          linkedWorkers: productionLink?.members ?? [],
        };
      });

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
      res.status(500).json({ message: getErrorMessage(error) });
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
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
