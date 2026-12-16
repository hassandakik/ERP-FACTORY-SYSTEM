// Extracted from ./balesReimportRoutes.ts to keep that module under the source-size cap.
import { lineAmount, MoneyDecimal } from "../../../lib/money";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { writeAuditEvent } from "../../../services/audit/auditService";
import { sendStockImportRefusal } from "../../../services/factory/stockImportPolicy";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../../services/inventory/stockMovementIntegrityService";
import { writeDaybookEntry } from "../helpers/_helpers";
import { factoryBaleImportBatches, stockGroups, stockItems } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { canonicalStockMovementAdapter } from "./canonicalStockMovementAdapter";
import { validateRequest } from "../../../lib/validateRequest";
import { reimportInput, spreadsheetUpload } from "./balesReimportRoutesUpload";
import { readBaleReimportWorkbook } from "./readBaleReimportWorkbook";
import { prepareBaleReimportBatchTx } from "./prepareBaleReimportBatchTx";
import { createReimportedBalesTx } from "./createReimportedBalesTx";
import { factoryStockGroupCode } from "./factoryStockGroupCode";

export function registerBaleReimportRoute(app: Express) {
  // Wave 18 C (owner decision): a spreadsheet creates stock value with no
  // journal, so the reimport is Admin/Owner only (Developer passes), refused
  // once the perpetual cut-over is applied, and audited in its transaction; its
  // bales belong to an import batch the readiness report lists at the
  // spreadsheet's cost (stockImportPolicy.ts).
  app.post(
    "/api/factory/bales/reimport",
    requireAuth,
    requireRole("Admin", "Owner"),
    spreadsheetUpload,
    validateRequest(reimportInput),
    async (req: Request, res: Response) => {
      if (!req.file) return res.status(400).json({ message: "No file uploaded" });

      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const baleReimportWorkbook = await readBaleReimportWorkbook(res, req.file.buffer);
        if (baleReimportWorkbook.done) return baleReimportWorkbook.value;
        const { rows } = baleReimportWorkbook;

        const result = await db.transaction(async (tx) => {
          const { productByName, productByArticle, categoryByName, batch, costedMixIds, droppedMixBatchIds } =
            await prepareBaleReimportBatchTx(tx, req, companyId, rows);

          const { createdBales, totalWeight } = await createReimportedBalesTx(tx, {
            companyId,
            rows,
            productByName,
            productByArticle,
            categoryByName,
            costedMixIds,
            batch,
          });

          const stockGroupCache = new Map<string, number>();
          const stockItemCache = new Map<string, number>();

          for (const bale of createdBales) {
            if (bale.status === "REMOVED" || bale.status === "DELETED") continue;

            const itemCode: string = bale.articleCode || bale.baleCode;
            if (!itemCode) continue;
            const locId = bale.erpLocationId;
            if (!locId) continue;

            const product = bale._product;
            let stockGroupId: number | null = null;
            if (bale.category) {
              const catName = bale.category as string;
              const catId = product?.categoryId as number | undefined;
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

            let erpStockItemId = stockItemCache.get(itemCode);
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
                    name: bale.productName as string,
                    uom: "BALE",
                    active: true,
                    ...(stockGroupId ? { stockGroupId } : {}),
                  })
                  .returning({ id: stockItems.id });
                erpStockItemId = created.id;
              }
              stockItemCache.set(itemCode, erpStockItemId);
            }

            const baleCost = lineAmount(bale.weightKg, bale.costPerKg);
            await adjustInventory(tx, locId, erpStockItemId, 1, companyId, baleCost.toNumber());
            await postStockMovementTx(
              tx,
              {
                companyId,
                stockItemId: erpStockItemId,
                kind: "receipt",
                quantity: "1",
                unitCost: MoneyDecimal.max(baleCost, 0).toFixed(),
                toLocationId: locId,
                occurredAt: (bale.finalizedAt instanceof Date ? bale.finalizedAt : new Date()).toISOString(),
                source: {
                  sourceType: "factory_bale_reimport",
                  sourceId: String(bale.id),
                  idempotencyKey: `factory-bale-reimport:${companyId}:${bale.id}`,
                },
                actor: {
                  userId: req.session.userId,
                  username: req.session.username,
                  reason: `Bale reimport ${bale.referenceNumber}`,
                },
                allowNegativeStock: true,
              },
              canonicalStockMovementAdapter
            );
          }

          await tx
            .update(factoryBaleImportBatches)
            .set({ baleCount: createdBales.length, totalWeightKg: totalWeight.toFixed(3) })
            .where(eq(factoryBaleImportBatches.id, batch.id));
          await writeAuditEvent(
            {
              userId: req.session.userId ?? "unknown",
              username: getUsername(req),
              companyId,
              action: "import",
              tableName: "factory_bale_import_batches",
              recordId: batch.id,
              recordIdentifier: `bale reimport: ${createdBales.length} bale(s) at spreadsheet cost`,
              metadata: {
                source: "factory_bale_reimport",
                fileName: req.file?.originalname ?? null,
                baleIds: createdBales.map((bale) => bale.id),
                droppedMixBatchIds,
                totalCost: createdBales
                  .reduce((sum, bale) => sum.plus(lineAmount(bale.weightKg, bale.costPerKg)), new MoneyDecimal(0))
                  .toFixed(2),
              },
            },
            tx
          );

          return { count: createdBales.length, totalWeight, batchId: batch.id };
        });

        const today = req.body.txDate || getClientDate(req);
        await writeDaybookEntry(db, {
          companyId,
          txDate: today,
          txType: "BALE_REIMPORT",
          description: `Reimported ${result.count} bale(s) with original reference numbers (${result.totalWeight.toFixed(1)} kg)`,
        });

        res.json({ imported: result.count, totalWeight: result.totalWeight, batchId: result.batchId });
      } catch (error: unknown) {
        if (sendStockImportRefusal(res, error)) return;
        logger.error("Error reimporting bales:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function getCacheKey(catId: number | undefined, catName: string) {
  return catId ? String(catId) : catName;
}

function getUsername(req: Request) {
  return req.session.username || "unknown";
}
