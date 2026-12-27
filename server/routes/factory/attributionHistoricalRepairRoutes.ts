import type { Express, Request, Response } from "express";

import { requireAuth, requireRole } from "../../auth";
import { logger } from "../../lib/logger";
import { resolveRequestCompanyId } from "../../services/security/requestCompanyScope";
import { validateRequest } from "../../lib/validateRequest";
import { sendHttpError } from "../../lib/httpHandlers";
import {
  repairAttributionInput,
  inspectCompanyAttribution,
  APPLY_CONFIRMATION,
} from "../../services/factory/attributionRepairInspection";
import { repairUserAttribution } from "../../services/factory/repairUserAttribution";

export function registerAttributionHistoricalRepairRoutes(app: Express): void {
  app.post(
    "/api/factory/admin/repair-truncated-user-attribution",
    requireAuth,
    requireRole("Admin"),
    validateRequest(repairAttributionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveRequestCompanyId(req);
        const dryRun = req.body?.dryRun !== false;
        const inspection = await inspectCompanyAttribution(companyId);

        if (dryRun) {
          return res.json({
            dryRun: true,
            confirmationRequired: APPLY_CONFIRMATION,
            candidateCount: inspection.candidates.length,
            candidates: inspection.candidates,
            unresolvedCount: inspection.unresolved.length,
            unresolved: inspection.unresolved,
          });
        }

        if (req.body?.confirmation !== APPLY_CONFIRMATION) {
          return res.status(400).json({
            message: `Set confirmation to ${APPLY_CONFIRMATION} to apply the repair`,
          });
        }

        const repaired = await repairUserAttribution({ inspection, companyId });

        logger.info(
          JSON.stringify({
            event: "historical_user_attribution_repair_applied",
            userId: req.session.userId ?? null,
            companyId,
            repairedCount: repaired.length,
            unresolvedCount: inspection.unresolved.length,
            repairedRows: repaired.map((row) => ({
              table: row.table,
              rowId: row.rowId,
              userId: row.userId,
            })),
          })
        );

        return res.json({
          dryRun: false,
          repairedCount: repaired.length,
          repaired,
          unresolvedCount: inspection.unresolved.length,
          unresolved: inspection.unresolved,
        });
      } catch (error: unknown) {
        logger.error("POST /api/factory/admin/repair-truncated-user-attribution error", { error });
        return sendHttpError(res, error);
      }
    }
  );
}
