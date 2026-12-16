import { hasActiveBaleOrder } from "../../../services/factory/bales/hasActiveBaleOrder";
import { restoreToStockInput } from "./restoreToStockInput";
import { recoverBaleRecord } from "./recoverBaleRecord";
// Extracted from ./balesCrudRoutes.ts
import { toMoney } from "../../../lib/money";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { adjustInventory } from "../../../inventoryHelper";
import { createDatabaseStockMovementAdapter } from "../../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../../services/inventory/stockMovementIntegrityService";
import { baleRemovalKey, inspectBaleRemovalCyclesTx } from "../stock/baleRemovalCycles";
import { BaleStatusChangeRefusal } from "../../../services/factory/baleStatusPolicy";
import { restoreLegacyDeletedBaleTx } from "./restoreLegacyDeletedBaleTx";
import { factoryBaleProducts, factoryBales, factoryPhysicalBaleDeletions, stockItems } from "@shared/schema";
import { eq, and, desc } from "drizzle-orm";
import {
  assertNoLiveLoadingLinkOutsideLoadingStatusTx,
  assertNotOnFinalizedOrderTx,
  baleWriteErrorResponse,
  lockPriorityScanQueueTx,
} from "./baleStatusWriteGuards";
import { recordBaleReentry } from "./recordBaleReentry";

export function registerBaleRestoreToStockRoute(app: Express) {
  /**
   * Physically removed bales cannot be revived through PATCH /status: that
   * changes a factory stock count without reversing the actual ERP debit.
   * This supervised route restores one physical bale and its original canonical
   * removal movement atomically. The original deletion evidence stays immutable.
   */
  app.post(
    "/api/factory/bales/:id/restore-to-stock",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(restoreToStockInput),
    async (req: Request, res: Response) => {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const id = parseId(req.params.id);
      if (id === null) return res.status(400).json({ message: "Invalid bale id" });
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (!reason || reason.length > 500) {
        return res.status(400).json({ message: "A restoration reason of up to 500 characters is required" });
      }
      const actorId = req.session.userId == null ? null : String(req.session.userId);
      const actorName = req.session.username || actorId || "unknown";
      try {
        const result = await db.transaction(async (tx) => {
          await lockPriorityScanQueueTx(tx, companyId);
          const [bale] = await tx
            .select()
            .from(factoryBales)
            .where(and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId)))
            .for("update");
          if (req.body.recoverRecordOnly === true)
            return recoverBaleRecord(tx, {
              companyId,
              id,
              actorId,
              actorName,
              reason,
              bale,
              legacyReconstruction: req.body.legacyReconstruction,
            });
          if (!bale) return { outcome: "missing" as const };
          // Older deletions can have DELETED status without a timestamp.
          // The physical movement/deletion evidence below determines the restoration path.
          if (bale.status !== "DELETED") {
            throw new BaleStatusChangeRefusal("Only a deleted bale can be restored to stock.", [
              { id, from: bale.status, to: "IN_STOCK" },
            ]);
          }

          const physicalDeletions = await tx
            .select()
            .from(factoryPhysicalBaleDeletions)
            .where(
              and(eq(factoryPhysicalBaleDeletions.companyId, companyId), eq(factoryPhysicalBaleDeletions.baleId, id))
            )
            .orderBy(desc(factoryPhysicalBaleDeletions.id));
          const physicalDeletion = physicalDeletions[0];
          if (!physicalDeletion) {
            const restored = await restoreLegacyDeletedBaleTx(
              tx,
              companyId,
              bale,
              actorId || "unknown",
              actorName,
              reason
            );
            if (!restored) throw new Error("Bale status changed while restoring; transaction cancelled");
            return { outcome: "restored" as const, ...restored, legacy: true };
          }

          const locationId = physicalDeletion.originalLocationId;
          if (
            !locationId ||
            bale.erpLocationId !== locationId ||
            !["IN_STOCK", "RESERVED_FOR_ORDER"].includes(physicalDeletion.previousStatus)
          ) {
            throw new BaleStatusChangeRefusal(
              "Original inventory location or stock status cannot be verified. Reconcile this bale before re-entry.",
              [{ id, from: bale.status, to: "IN_STOCK" }]
            );
          }
          await assertNotOnFinalizedOrderTx(tx, companyId, "IN_STOCK", [id]);
          await assertNoLiveLoadingLinkOutsideLoadingStatusTx(tx, companyId, [id], "IN_STOCK");
          if (await hasActiveBaleOrder(tx, id, companyId)) {
            throw new BaleStatusChangeRefusal("Remove the bale from its active customer order before restoring it.", [
              { id, from: bale.status, to: "IN_STOCK" },
            ]);
          }

          const cycles = await inspectBaleRemovalCyclesTx(tx, companyId, id);
          const expectedKey = baleRemovalKey(
            companyId,
            id,
            physicalDeletions.length > 1 ? physicalDeletion.id : undefined
          );
          const original = cycles.open[0];
          if (
            !cycles.valid ||
            cycles.open.length !== 1 ||
            cycles.removals.length !== physicalDeletions.length ||
            !original ||
            original.locationId !== locationId ||
            original.idempotencyKey !== expectedKey
          ) {
            throw new BaleStatusChangeRefusal(
              "The current stock debit is missing, already reversed, or inconsistent. Reconcile inventory before restoring this bale.",
              [{ id, from: bale.status, to: "IN_STOCK" }]
            );
          }
          // The original movement must be reversed against its original SKU.
          // If the bale has since been relabelled, reclassify that same unit
          // to the current catalogue SKU without adding a second physical bale.
          const [product] = bale.productId
            ? await tx
                .select({ articleCode: factoryBaleProducts.articleCode, code: factoryBaleProducts.code })
                .from(factoryBaleProducts)
                .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.id, bale.productId)))
                .limit(1)
            : [];
          const currentCode = bale.productId
            ? product?.articleCode || product?.code
            : bale.articleCode || bale.baleCode;
          const [originalItem] = await tx
            .select({ id: stockItems.id, code: stockItems.code })
            .from(stockItems)
            .where(and(eq(stockItems.companyId, companyId), eq(stockItems.id, original.stockItemId)))
            .limit(1);
          const currentItems = currentCode
            ? await tx
                .select({ id: stockItems.id, code: stockItems.code })
                .from(stockItems)
                .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, currentCode)))
                .limit(2)
            : [];
          if (!originalItem || currentItems.length !== 1) {
            throw new BaleStatusChangeRefusal(
              "The original or current inventory item cannot be uniquely verified. Reconcile the product mapping before restoring.",
              [{ id, from: bale.status, to: "IN_STOCK" }]
            );
          }
          const currentItem = currentItems[0];
          const reclassified = currentItem.id !== originalItem.id;
          const movementAdapter = createDatabaseStockMovementAdapter();
          const occurredAt = new Date().toISOString();

          const movement = await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId: original.stockItemId,
              kind: "reversal",
              quantity: "1",
              unitCost: String(original.unitCost),
              toLocationId: locationId,
              reversalOfMovementId: original.id,
              occurredAt,
              source: {
                sourceType: "factory_bale_reentry",
                sourceId: String(id),
                idempotencyKey: `factory-bale-reentry:${companyId}:${id}:${original.id}`,
              },
              actor: { userId: actorId, username: actorName, reason },
            },
            movementAdapter
          );
          if (movement.idempotent) {
            throw new BaleStatusChangeRefusal("This bale has already been restored to ERP inventory.", [
              { id, from: bale.status, to: "IN_STOCK" },
            ]);
          }
          const reentryMovementIds = movement.movements.map((row) => row.id);
          if (reclassified) {
            // The old SKU's reversal and equal offset net to zero. Only the
            // current SKU gets a materialized receipt, at the original debit's
            // recorded cost. The three canonical legs share one transaction.
            for (const leg of [
              { stockItemId: originalItem.id, fromLocationId: locationId, suffix: "out" },
              { stockItemId: currentItem.id, toLocationId: locationId, suffix: "in" },
            ]) {
              const correction = await postStockMovementTx(
                tx,
                {
                  companyId,
                  stockItemId: leg.stockItemId,
                  kind: "adjustment",
                  quantity: "1",
                  unitCost: String(original.unitCost),
                  fromLocationId: leg.fromLocationId,
                  toLocationId: leg.toLocationId,
                  occurredAt,
                  source: {
                    sourceType: "factory_bale_reentry_reclassification",
                    sourceId: String(id),
                    idempotencyKey: `factory-bale-reentry-reclass:${companyId}:${id}:${original.id}:${leg.suffix}`,
                  },
                  // The old item is unchanged on net, including if it was short.
                  allowNegativeStock: leg.suffix === "out",
                  actor: { userId: actorId, username: actorName, reason },
                },
                movementAdapter
              );
              if (correction.idempotent) throw new Error("Re-entry product correction already exists");
              reentryMovementIds.push(...correction.movements.map((row) => row.id));
            }
            const receipt = await adjustInventory(
              tx,
              locationId,
              currentItem.id,
              1,
              companyId,
              undefined,
              undefined,
              undefined,
              { incomingValue: String(original.unitCost) }
            );
            if (!toMoney(receipt.valueDelta).equals(toMoney(original.unitCost))) {
              throw new BaleStatusChangeRefusal(
                "Current inventory has a shortage valuation conflict. Reconcile its value before restoring.",
                [{ id, from: bale.status, to: "IN_STOCK" }]
              );
            }
          } else {
            await adjustInventory(tx, locationId, original.stockItemId, 1, companyId);
          }
          const [restored] = await tx
            .update(factoryBales)
            .set({ status: "IN_STOCK", deletedAt: null, updatedAt: new Date() })
            .where(
              and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId), eq(factoryBales.status, "DELETED"))
            )
            .returning({ id: factoryBales.id, status: factoryBales.status });
          if (!restored) throw new Error("Bale status changed while restoring; transaction cancelled");

          await recordBaleReentry(tx, {
            companyId,
            id,
            bale,
            physicalDeletion,
            original,
            currentItem,
            reentryMovementIds,
            locationId,
            reclassified,
            reason,
            actorId,
            actorName,
          });
          return {
            outcome: "restored" as const,
            ...restored,
            legacy: false,
            movementIds: reentryMovementIds,
            reclassified,
          };
        });
        if (result.outcome === "missing") return res.status(404).json({ message: "Bale not found" });
        res.json(result);
      } catch (error: unknown) {
        baleWriteErrorResponse(res, error);
      }
    }
  );
}
