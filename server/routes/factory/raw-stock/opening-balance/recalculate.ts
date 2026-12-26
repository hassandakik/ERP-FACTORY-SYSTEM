/**
 * rawStockBalanceRoutesLegacy: RawStockRecalculateUsed endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { recalculateBaleCostsInput, recalculateUsedInput } from "../rawStockWriteRouteSchemas";
import { checkFactoryAdmin } from "../../helpers/_helpers";
import { FACTORY_BALE_RECOST_MOVED_MESSAGE, planBaleRecost } from "../../../../services/factory/bale-recost/baleRecost";
import { recalculateOpeningBalanceUsedKg } from "./recalculateOpeningBalanceUsedKg";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

export function registerRawStockRecalculateUsedRoutes(app: Express) {
  // Recalculate usedKg for all factory_raw_stock records based on ACTIVE (non-deleted) mix batch sources.
  // Dangerous bulk recalc — bulk-overwrites usedKg for every raw stock record in the
  // company. Admin-only, defaults to a dry-run diff preview, and audit-logs every apply.
  // Only counts sources from mix batches that are NOT soft-deleted and NOT status='DELETED'.
  app.post(
    "/api/factory/raw-stock/recalculate-used",
    requireAuth,
    validateRequest(recalculateUsedInput),
    async (req: Request, res: Response) => {
      return await recalculateOpeningBalanceUsedKg(req, res);
    }
  );

  // ── Recalculate bale costs (retired as a direct write, wave 11) ──
  // It bulk-overwrote every bale of every mix batch, sold bales included, at
  // the batch's cost per kg. Bales and open mixes are now re-costed only through
  // the reviewed preview → Owner confirm → apply (services/factory/baleRecost.ts,
  // /api/factory/bale-cost/recost-*). A dry run still answers, with that plan;
  // { confirm: true } is refused with 410.
  app.post(
    "/api/factory/raw-stock/recalculate-bale-costs",
    requireAuth,
    validateRequest(recalculateBaleCostsInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        if (req.body?.confirm === true) {
          return res
            .status(410)
            .json({ code: "FACTORY_BALE_RECOST_MOVED", message: FACTORY_BALE_RECOST_MOVED_MESSAGE });
        }
        const plan = await planBaleRecost(companyId);
        res.json({
          dryRun: true,
          wouldUpdate: plan.bales.length,
          changes: plan.bales.map((bale) => ({
            baleId: bale.id,
            mixBatchId: bale.mixBatchId,
            oldCostPerKg: bale.oldCostPerKg,
            newCostPerKg: bale.newCostPerKg,
            oldTotalCost: bale.oldTotalCost,
            newTotalCost: bale.newTotalCost,
          })),
          recostPlan: plan,
          message: FACTORY_BALE_RECOST_MOVED_MESSAGE,
        });
      } catch (error: unknown) {
        logger.error("Error recalculating bale costs:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  // ───────────────────────────────────────────────
  // 6. Factory Mix Batches
  // ───────────────────────────────────────────────
}
