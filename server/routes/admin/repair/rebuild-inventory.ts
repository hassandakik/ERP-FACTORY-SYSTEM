/**
 * adminRepairRoutes: AdminRebuildInventory endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  divideInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
} from "../../../lib/inventoryMath";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  assertNoInventoryCutoverTx,
  sendInventoryCutoverRefusal,
} from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import { inventory } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  createExpectedInventory,
  enrichInventoryDiscrepancies,
  findInventoryDiscrepancies,
  fixStaleTransferFlags,
  rebuildInventoryInput,
} from "./rebuild-inventoryHelpers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import {
  replayOffloads,
  replayTransfers,
  replayAdjustments,
  replaySales,
  replayCreditAndDebitNotes,
} from "../../../services/inventory/expectedInventoryReplay";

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

        const { expectedInv, addToExpected } = createExpectedInventory();

        await replayOffloads(companyId, addToExpected);

        await replayTransfers(companyId, addToExpected);

        await replayAdjustments(companyId, addToExpected);

        await replaySales(companyId, addToExpected);

        await replayCreditAndDebitNotes(companyId, addToExpected);

        const { currentInventory, currentMap, discrepancies } = await findInventoryDiscrepancies(
          companyId,
          expectedInv
        );

        let fixesApplied = 0;
        if (!dryRun && discrepancies.length > 0) {
          await db.transaction(async (tx) => {
            for (const d of discrepancies) {
              const key = `${d.locationId}-${d.stockItemId}`;
              const current = currentMap.get(key);
              const avgRate = divideInventoryValues(d.expectedValue, d.expectedQty);
              const values = {
                quantity: inventoryQuantity(d.expectedQty),
                totalValue: inventoryMoney(d.expectedValue),
                averageRate: inventoryUnitCost(avgRate),
                lastUpdated: new Date(),
              };

              if (current && current.id) {
                await tx.update(inventory).set(values).where(eq(inventory.id, current.id));
              } else {
                await tx.insert(inventory).values({
                  companyId,
                  locationId: d.locationId,
                  stockItemId: d.stockItemId,
                  ...values,
                });
              }
              fixesApplied++;
            }
          });
        }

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
