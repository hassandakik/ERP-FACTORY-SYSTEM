/**
 * factoryBalesRoutes: BalesFinalize endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";

import { adjustInventory } from "../../../inventoryHelper";
import { writeDaybookEntry } from "../helpers/_helpers";
import { factoryCategories, factoryBaleProducts, stockItems, stockGroups, locations } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { FACTORY_BALE_RECOST_MOVED_MESSAGE } from "../../../services/factory/bale-recost/baleRecost";
import { createDatabaseStockMovementAdapter } from "../../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../../services/inventory/stockMovementIntegrityService";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { finalizeInput } from "./balesPressingRoutesSchemas";
import { validateFinalizeRequest } from "./validateFinalizeRequest";
import { finalizePressingBalesTx } from "./finalizePressingBalesTx";
import { factoryStockGroupCode } from "./factoryStockGroupCode";

// The retired backfill takes no input.
const backfillCostsInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

export function registerBalesFinalizeRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // 9. Factory Finalize
  // ───────────────────────────────────────────────

  app.post(
    "/api/factory/finalize",
    requireAuth,
    validateRequest(finalizeInput),
    async (req: Request, res: Response) => {
      try {
        const finalizeRequest = await validateFinalizeRequest(req, res);
        if (finalizeRequest.done) return finalizeRequest.value;
        const { companyId, pressingBatchId, scannedBaleIds, erpLocationId, mixBatchId } = finalizeRequest;

        const result = await db.transaction(async (tx) => {
          const finalizedPressing = await finalizePressingBalesTx(
            { pressingBatchId, companyId, mixBatchId, scannedBaleIds, erpLocationId },
            tx,
            req
          );
          const { balesToFinalize, missingBales, updatedBales, isFullyFinalized } = finalizedPressing;

          const productIds: number[] = [];
          for (const b of balesToFinalize) {
            if (b.productId && !productIds.includes(b.productId)) productIds.push(b.productId);
          }
          const factoryProducts =
            productIds.length > 0
              ? await tx.select().from(factoryBaleProducts).where(inArray(factoryBaleProducts.id, productIds))
              : [];

          const productMap = new Map(factoryProducts.map((p) => [p.id, p]));

          const categoryIdSet = new Set<number>();
          factoryProducts.forEach((p) => {
            if (p.categoryId) categoryIdSet.add(p.categoryId);
          });
          const categoryIds = Array.from(categoryIdSet);
          const factoryCats =
            categoryIds.length > 0
              ? await tx.select().from(factoryCategories).where(inArray(factoryCategories.id, categoryIds))
              : [];
          const categoryMap = new Map(factoryCats.map((c) => [c.id, c]));

          const stockGroupCache = new Map<string, number>();

          const stockItemCache = new Map<string, number>();

          for (const bale of balesToFinalize) {
            const factoryProduct = productMap.get(bale.productId as number);
            if (!factoryProduct) continue;

            const itemCode: string = factoryProduct.articleCode || factoryProduct.code;
            if (!itemCode) continue;

            let stockGroupId: number | null = null;
            if (factoryProduct.categoryId) {
              const cat = categoryMap.get(factoryProduct.categoryId);
              if (cat) {
                const catName = cat.name as string;
                const catId = cat.id as number;
                const cacheKey = getCacheKey(catId, catName);
                const cached = stockGroupCache.get(cacheKey);
                if (cached) {
                  stockGroupId = cached;
                } else {
                  const [existingGroup] = await tx
                    .select({ id: stockGroups.id })
                    .from(stockGroups)
                    .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.name, catName)));

                  if (existingGroup) {
                    stockGroupId = existingGroup.id;
                  } else {
                    // Use the category's own ID for a collision-free code
                    const groupCode = factoryStockGroupCode(catId, catName);
                    const [created] = await tx
                      .insert(stockGroups)
                      .values({ companyId, name: catName, code: groupCode })
                      .onConflictDoNothing()
                      .returning({ id: stockGroups.id });
                    if (created) {
                      stockGroupId = created.id;
                    } else {
                      const [byCode] = await tx
                        .select({ id: stockGroups.id })
                        .from(stockGroups)
                        .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.code, groupCode)));
                      stockGroupId = byCode?.id;
                    }
                  }
                  if (stockGroupId !== undefined) stockGroupCache.set(cacheKey, stockGroupId);
                }
              }
            }

            let erpStockItemId: number | undefined = stockItemCache.get(itemCode);

            if (!erpStockItemId) {
              const [existing] = await tx
                .select({ id: stockItems.id, stockGroupId: stockItems.stockGroupId })
                .from(stockItems)
                .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, itemCode)));

              if (existing) {
                erpStockItemId = existing.id;
                if (stockGroupId && !existing.stockGroupId) {
                  await tx.update(stockItems).set({ stockGroupId }).where(eq(stockItems.id, existing.id));
                }
              } else {
                const [created] = await tx
                  .insert(stockItems)
                  .values({
                    companyId,
                    code: itemCode,
                    name: factoryProduct.name as string,
                    uom: "BALE",
                    active: true,
                    ...getStockGroupId(stockGroupId),
                  })
                  .returning({ id: stockItems.id });
                erpStockItemId = created.id;
              }
              stockItemCache.set(itemCode, erpStockItemId);
            }

            // The ERP mirror of factory bales is quantity only (wave 11): the
            // factory values its bales, so the mirror receives at rate 0.
            await adjustInventory(tx, erpLocationId, erpStockItemId, 1, companyId, 0);

            // Canonical evidence for the bale this finalisation brought into ERP
            // stock, on the same transaction that raised the inventory. A bale is
            // one unit at its own cost, and its id is the natural document key —
            // finalising the same bale twice is a replay, not a second unit.
            await postStockMovementTx(
              tx,
              {
                companyId,
                stockItemId: erpStockItemId,
                kind: "receipt",
                quantity: "1",
                unitCost: "0",
                toLocationId: erpLocationId,
                occurredAt: new Date().toISOString(),
                source: {
                  sourceType: "factory-bale-finalize",
                  sourceId: String(bale.id),
                  idempotencyKey: `factory-bale-finalize:${bale.id}`,
                },
                allowNegativeStock: true,
              },
              canonicalStockMovementAdapter
            );
          }

          return {
            updated: updatedBales.length,
            bales: updatedBales,
            missingBales: missingBales.map((b) => ({
              id: b.id,
              referenceNumber: b.referenceNumber,
              productName: b.productName,
              articleCode: b.articleCode,
              weightKg: b.weightKg,
            })),
            isFullyFinalized,
          };
        });

        const today = req.body.txDate || getClientDate(req);
        const [finalizeLocation] = await db
          .select({ name: locations.name })
          .from(locations)
          .where(eq(locations.id, erpLocationId));
        await writeDaybookEntry(db, {
          companyId,
          txDate: today,
          txType: "BALE_FINALIZE",
          referenceId: pressingBatchId,
          description: `Finalized ${result.updated} bale${result.updated !== 1 ? "s" : ""} to ${finalizeLocation?.name || `location #${erpLocationId}`}`,
          amountCurrency: 0,
        });

        if (result.updated > 0) {
          notifyFactoryCommitted({
            eventType: "FACTORY_BALES_FINALIZED",
            companyId,
            entityType: "factory_pressing_batch",
            entityId: pressingBatchId,
            userId: req.session.userId,
            reference: `${result.updated} bales finalized`,
            title: "Factory bales finalized",
            isUpdate: true,
          });
        }
        res.json(result);
      } catch (error: unknown) {
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error finalizing pressing batch:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Retired (wave 11): it re-costed every in-stock bale from its mix's sources
  // at the containers' native-currency cost, automatically and unaudited. Bales
  // and open mixes are re-costed only through the reviewed preview → Owner
  // confirm → apply (GET /api/factory/bale-cost/recost-preview, POST
  // /api/factory/bale-cost/recost-apply).
  app.post(
    "/api/factory/bales/backfill-costs",
    requireAuth,
    validateRequest(backfillCostsInput),
    async (_req: Request, res: Response) => {
      res.status(410).json({ code: "FACTORY_BALE_RECOST_MOVED", message: FACTORY_BALE_RECOST_MOVED_MESSAGE });
    }
  );
}

function getCacheKey(catId: number, catName: string) {
  return String(catId || catName);
}

function getStockGroupId(stockGroupId: number | null) {
  return stockGroupId ? { stockGroupId } : {};
}
