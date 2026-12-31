import { isRoleIn, ADMIN_OR_OWNER_ROLES } from "@shared/roleGroups";
import { pressingToday } from "@shared/pressingTimeZone";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { logger } from "../../../lib/logger";
import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import { mondayOfProductionBonusWeek } from "@shared/productionTargetBonusWeeklyMethod";
import { weeklyBonusReviewSnapshot, weeklyBonusReviewToken } from "../../../services/factory/weeklyBonusReviewSnapshot";
import { apiError } from "@shared/i18n/serverMessages";
import { defined } from "@shared/defined";
import { sendHttpError } from "../../../lib/httpHandlers";
import {
  guard,
  loadWeeklyFlatBonusProposal,
} from "../../../services/factory/staff-tracking/productionTargetBonusWeeklyPreviewData";

const allowed = (req: Request): boolean =>
  isRoleIn(ADMIN_OR_OWNER_ROLES, String(req.session.currentRole || req.user?.role || ""));
const companyFor = (req: Request): number | null => {
  const id = Number(resolveActiveCompanyId(req));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

/** Phase 13: read-only, finalized-week eligibility. No new award or payment path. */
export function registerProductionTargetBonusWeeklyPreviewRoutes(app: Express): void {
  app.get(
    "/api/factory/production-target-bonuses/weekly-preview",
    requireAuth,
    guard,
    async (req: Request, res: Response) => {
      if (!allowed(req)) return res.status(403).json(apiError("ADMIN_OR_OWNER_REQUIRED"));
      const companyId = companyFor(req);
      if (!companyId) return res.status(400).json(apiError("FACTORY_COMPANY_REQUIRED"));
      const weekOf = req.query.weekOf;
      if (!isBonusCategoryDate(weekOf) || weekOf > pressingToday())
        return res.status(400).json({ message: "Select a valid past or current production date" });
      const weekStart = defined(mondayOfProductionBonusWeek(weekOf), "production bonus week start");
      try {
        const proposal = await loadWeeklyFlatBonusProposal(companyId, weekStart);
        const workers = proposal.workers.map((worker) => ({
          ...worker,
          reviewToken: worker.eligible
            ? weeklyBonusReviewToken(weeklyBonusReviewSnapshot(companyId, proposal, worker))
            : null,
        }));
        res.setHeader("Cache-Control", "private, no-store");
        return res.json({ ...proposal, workers });
      } catch (error) {
        logger.error("Production Targets weekly bonus preview failed", { error });
        return sendHttpError(res, error, { message: "Could not calculate weekly bonus eligibility" });
      }
    }
  );
}
