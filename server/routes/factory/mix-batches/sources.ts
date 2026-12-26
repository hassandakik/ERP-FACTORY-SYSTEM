import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { maskMixCosts } from "../../../services/security/factoryReportFieldPolicy";
import { requireFactoryReportReadAccess } from "../../../services/security/factoryReportReadAccess";
/**
 * factoryMixBatchRoutes: FactoryMixBatchSource endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { errorFacts } from "@shared/errorFacts";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { assignBalesInput } from "./mixBatchWriteSchemas";
import {
  factorySuppliers,
  factoryContainers,
  factoryMixBatches,
  factoryMixBatchSources,
  factoryBales,
} from "@shared/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { sumMoney, toMoney } from "../../../lib/money";
import { getClientDate } from "../../../lib/dateUtils";
import {
  baleCostFromMix,
  FACTORY_COST_SCALE,
  mixCostForPressing,
  sendFactoryCostBasisRefusal,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerFactoryMixBatchSourceRoutes(app: Express) {
  // Assign existing (unlinked) bales to a mix batch
  app.post(
    "/api/factory/mix-batches/:id/assign-bales",
    requireAuth,
    validateRequest(assignBalesInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const mixBatchId = parseId(req.params.id);

        if (mixBatchId === null) return res.status(400).json({ message: "Invalid id" });
        const { baleIds } = req.body as { baleIds: number[] };

        if (!Array.isArray(baleIds) || baleIds.length === 0) {
          return res.status(400).json({ message: "baleIds must be a non-empty array" });
        }

        const [batch] = await db
          .select()
          .from(factoryMixBatches)
          .where(and(eq(factoryMixBatches.id, mixBatchId), eq(factoryMixBatches.companyId, companyId)));

        if (!batch) return res.status(404).json({ message: "Mix batch not found" });

        const bales = await loadBales(companyId, baleIds);

        if (bales.length !== baleIds.length) {
          const found = new Set(bales.map((bale) => bale.id));
          const missing = baleIds.filter((id) => !found.has(id));
          return res.status(400).json({
            message: `${missing.length} of the selected bales no longer exist in this company (id ${missing.slice(0, 10).join(", ")}). Refresh the list and select again.`,
          });
        }
        const alreadyLinked = bales.filter((b) => b.mixBatchId !== null);
        if (alreadyLinked.length > 0) {
          return res.status(400).json(linkedBalesRefusal(alreadyLinked));
        }

        const totalKg = sumMoney(bales.map((b) => b.weightKg));
        const availableKg = toMoney(batch.totalWeightKg).minus(toMoney(batch.usedKg));

        if (totalKg.greaterThan(availableKg.plus(0.001))) {
          return res.status(400).json({
            message: `Not enough remaining kg in this batch (need ${totalKg.toFixed(3)}, have ${availableKg.toFixed(3)})`,
          });
        }

        const now = new Date();
        await db.transaction(async (tx) => {
          await tx.update(factoryBales).set({ mixBatchId, updatedAt: now }).where(inArray(factoryBales.id, baleIds));

          // Wave 11: a bale from a mix costs weight × the mix's USD cost per kg, so
          // the mix weight this relieves is the bale value. Unsold bales take it;
          // sold bales keep the cost their sale took. A mix with no cost refuses
          // under perpetual inventory and leaves the bales' cost before it.
          const mixCost = await mixCostForPressing(tx, companyId, getClientDate(req), batch);
          if (mixCost.gt(0)) {
            for (const bale of bales) {
              if (
                !["IN_STOCK", "RESERVED_FOR_ORDER", "RESERVED_FOR_DISPATCH", "PENDING_PRESSING"].includes(bale.status)
              ) {
                continue;
              }
              const cost = baleCostFromMix(bale.weightKg, mixCost);
              await tx
                .update(factoryBales)
                .set({
                  costPerKg: cost.costPerKg.toFixed(FACTORY_COST_SCALE),
                  totalCost: cost.totalCost.toFixed(FACTORY_COST_SCALE),
                })
                .where(and(eq(factoryBales.id, bale.id), eq(factoryBales.companyId, companyId)));
            }
          }

          await tx
            .update(factoryMixBatches)
            .set({ usedKg: sql`${factoryMixBatches.usedKg} + ${totalKg.toFixed(3)}`, updatedAt: now })
            .where(eq(factoryMixBatches.id, mixBatchId));
        });

        res.json({ success: true, balesUpdated: baleIds.length, totalKg: totalKg.toNumber() });
      } catch (error: unknown) {
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error assigning bales to mix batch:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/factory/mix-batches/:id/sources", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const reportAccess = await requireFactoryReportReadAccess(req, res, companyId, { wholeCompany: true });
      if (!reportAccess) return;

      const id = parseId(req.params.id);

      if (id === null) return res.status(400).json({ message: "Invalid id" });

      const [batch] = await db
        .select({ id: factoryMixBatches.id })
        .from(factoryMixBatches)
        .where(and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId)));
      if (!batch) return res.status(404).json({ message: "Mix batch not found" });

      const results = await db
        .select({
          id: factoryMixBatchSources.id,
          mixBatchId: factoryMixBatchSources.mixBatchId,
          containerId: factoryMixBatchSources.containerId,
          supplierId: factoryMixBatchSources.supplierId,
          sourceBatchId: factoryMixBatchSources.sourceBatchId,
          sourceType: factoryMixBatchSources.sourceType,
          weightKg: factoryMixBatchSources.weightKg,
          costPerKg: factoryMixBatchSources.costPerKg,
          totalCost: factoryMixBatchSources.totalCost,
          createdAt: factoryMixBatchSources.createdAt,
          containerNumber: factoryContainers.containerNumber,
          supplierName: factorySuppliers.name,
          sourceBatchCode: sql<string>`(SELECT batch_code FROM factory_mix_batches WHERE id = ${factoryMixBatchSources.sourceBatchId} AND company_id = ${companyId})`,
        })
        .from(factoryMixBatchSources)
        .leftJoin(
          factoryContainers,
          and(eq(factoryMixBatchSources.containerId, factoryContainers.id), eq(factoryContainers.companyId, companyId))
        )
        .leftJoin(
          factorySuppliers,
          and(eq(factoryMixBatchSources.supplierId, factorySuppliers.id), eq(factorySuppliers.companyId, companyId))
        )
        .where(eq(factoryMixBatchSources.mixBatchId, id));

      // Historical source details MUST return recorded values. Replacing a
      // stored zero cost with today's supplier rate made the detail screen
      // disagree with its own batch header and concealed unvalued sources.
      // A future prospective-cost preview must use distinct fields/endpoint.
      const recordedSources = results.map((src) => ({
        ...src,
        recordedUnvalued:
          toMoney(src.weightKg).greaterThan(0) &&
          (toMoney(src.costPerKg).lessThanOrEqualTo(0) || toMoney(src.totalCost).lessThanOrEqualTo(0)),
      }));
      res.set("Cache-Control", "private, no-store");
      res.json(recordedSources.map((row) => maskMixCosts(row, reportAccess.visibility.costs)));
    } catch (error: unknown) {
      logger.error("Error fetching mix batch sources:", { error: error });
      sendHttpError(res, error);
    }
  });

  // ───────────────────────────────────────────────
  // 6b. Mix Batch Daily Consumption
  // ───────────────────────────────────────────────
}

/** Names the bales that already belong to a mix batch, and which batch. */
function linkedBalesRefusal(bales: { reference: string; mixBatchCode: string | null }[]) {
  const shown = bales.slice(0, 10).map((bale) => `${bale.reference} (${bale.mixBatchCode ?? "deleted batch"})`);
  const rest = bales.length > shown.length ? ` and ${bales.length - shown.length} more` : "";
  return {
    message: `${bales.length} bale(s) are already linked to a mix batch: ${shown.join(", ")}${rest}`,
    facts: errorFacts({ bale: bales.map((bale) => bale.reference).join(", ") }),
  };
}

async function loadBales(companyId: number, baleIds: number[]) {
  return await db
    .select({
      id: factoryBales.id,
      weightKg: factoryBales.weightKg,
      mixBatchId: factoryBales.mixBatchId,
      status: factoryBales.status,
      reference: factoryBales.referenceNumber,
      mixBatchCode: factoryMixBatches.batchCode,
    })
    .from(factoryBales)
    .leftJoin(factoryMixBatches, eq(factoryMixBatches.id, factoryBales.mixBatchId))
    .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.id, baleIds)));
}
