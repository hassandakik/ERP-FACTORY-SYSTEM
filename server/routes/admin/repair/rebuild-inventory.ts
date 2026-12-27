/**
 * adminRepairRoutes: AdminRebuildInventory endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  assertNoInventoryCutoverTx,
  sendInventoryCutoverRefusal,
} from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import { applyRebuiltInventory } from "../../../services/inventory/admin-stock-repair/applyRebuiltInventory";
import { stockRepairFailures } from "../../../services/inventory/admin-stock-repair/stockRepairFailure";
import {
  compareInventoryWithDocuments,
  enrichInventoryDiscrepancies,
  fixStaleTransferFlags,
  rebuildInventoryInput,
} from "../../../services/admin/repair/rebuild-inventoryHelpers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerAdminRebuildInventoryRoutes(app: Express) {
  app.post(
    "/api/admin/rebuild-inventory",
    requireAuth,
    requireRole("Admin"),
    validateRequest(rebuildInventoryInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { dryRun = true } = req.body;
        // Wave 11: applying the rebuild rewrites stock with no journal, so it is
        // refused after the company's perpetual-inventory cut-over (the dry run
        // stays available: it only reads).
        if (!dryRun) await assertNoInventoryCutoverTx(db, companyId, "rebuild-inventory");

        const { staleOptionalTrue, staleNonOptionalFalse, staleFlagsTotalCount } = await fixStaleTransferFlags(
          companyId,
          dryRun
        );

        const { currentInventory, discrepancies } = await compareInventoryWithDocuments(companyId);

        const { applied: fixesApplied, failed } = dryRun
          ? { applied: 0, failed: [] }
          : await applyRebuiltInventory(companyId, discrepancies);

        const enrichedDiscrepancies = await enrichInventoryDiscrepancies(companyId, discrepancies);

        const sendRebuildSummary = () => {
          res.json({
            success: true,
            dryRun,
            staleFlagsFound: staleFlagsTotalCount,
            staleFlagsFixed: dryRun ? 0 : staleFlagsTotalCount,
            staleFlagDetails: {
              optionalWithAppliedTrue: staleOptionalTrue.length,
              nonOptionalWithAppliedFalse: staleNonOptionalFalse.length,
            },
            totalInventoryRecords: currentInventory.length,
            discrepanciesFound: discrepancies.length,
            fixesApplied,
            ...stockRepairFailures(failed),
            discrepancies: enrichedDiscrepancies,
            warnings: [
              "Quick adjustments (manual add/subtract) are not backed by vouchers and cannot be replayed. They may appear as discrepancies.",
            ],
          });
        };
        sendRebuildSummary();
      } catch (error: unknown) {
        if (sendInventoryCutoverRefusal(res, error)) return;
        logger.error("Rebuild inventory error:", { error });
        sendHttpError(res, error);
      }
    }
  );
}
