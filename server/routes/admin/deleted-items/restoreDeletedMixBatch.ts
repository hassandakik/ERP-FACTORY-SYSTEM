// Extracted from ./restore.ts
import { utcToday } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { toMoney } from "../../../lib/money";
import { factoryRawStock, factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { eq, and, isNotNull, isNull } from "drizzle-orm";
import {
  MixLifecycleRefusal,
  requireMixDeletionSafe,
  requireMixLifecycleAvailable,
} from "../../../services/factory/mixLifecycle";
import { isPerpetualInventoryActive } from "../../../services/accounting/perpetualInventory/cutover";
import type { Response } from "express";

export async function restoreDeletedMixBatch(itemId: number, companyId: number, res: Response) {
  // Only exact, evidence-backed restoration is permitted. The old
  // restore updated every raw-stock row sharing a container and could
  // manufacture stock consumption a second time.
  const result = await db.transaction(async (tx) => {
    const [mix] = await tx
      .select()
      .from(factoryMixBatches)
      .where(
        and(
          eq(factoryMixBatches.id, itemId),
          eq(factoryMixBatches.companyId, companyId),
          isNotNull(factoryMixBatches.deletedAt)
        )
      )
      .for("update");
    if (!mix) return "not-deleted";
    requireMixDeletionSafe({ ...mix, deletedAt: null }, false);
    if (await isPerpetualInventoryActive(tx, companyId, utcToday())) {
      throw new MixLifecycleRefusal(
        "Restoring mix source consumption after perpetual inventory cutover requires an approved balancing journal."
      );
    }
    const sources = await tx
      .select({
        containerId: factoryMixBatchSources.containerId,
        sourceBatchId: factoryMixBatchSources.sourceBatchId,
        sourceType: factoryMixBatchSources.sourceType,
        weightKg: factoryMixBatchSources.weightKg,
      })
      .from(factoryMixBatchSources)
      .where(eq(factoryMixBatchSources.mixBatchId, itemId));
    if (!sources.length) {
      throw new MixLifecycleRefusal("Deleted mix lacks the source rows needed to reverse its original deletion.");
    }
    for (const src of sources) {
      const weight = toMoney(src.weightKg);
      if (!weight.isFinite() || weight.lte(0)) {
        throw new MixLifecycleRefusal("Invalid source kg in deleted mix; manual historical review required.");
      }
      const restoreSourceStock = async () => {
        if (src.containerId != null) {
          // Refuse unverified supplier-only ADD stock or ambiguous
          // original container allocation rather than overdraw it.
          if (src.sourceType === "SUPPLIER_ADJUSTMENT_BACKED") {
            throw new MixLifecycleRefusal("ADD-backed supplier stock needs dated adjustment evidence before restore.");
          }
          const rows = await tx
            .select({
              id: factoryRawStock.id,
              receivedKg: factoryRawStock.receivedKg,
              usedKg: factoryRawStock.usedKg,
            })
            .from(factoryRawStock)
            .where(
              and(
                eq(factoryRawStock.companyId, companyId),
                eq(factoryRawStock.containerId, src.containerId),
                isNull(factoryRawStock.deletedAt)
              )
            )
            .for("update");
          if (rows.length !== 1 || toMoney(rows[0].receivedKg).minus(rows[0].usedKg).lt(weight)) {
            throw new MixLifecycleRefusal(
              "Restoring this mix would consume unavailable or ambiguously attributed container stock."
            );
          }
          await tx
            .update(factoryRawStock)
            .set({
              usedKg: toMoney(rows[0].usedKg).plus(weight).toFixed(3),
            })
            .where(and(eq(factoryRawStock.id, rows[0].id), eq(factoryRawStock.companyId, companyId)));
        } else if (src.sourceBatchId != null) {
          const restoreParentStock = async (sourceBatchId: number) => {
            const [parent] = await tx
              .select()
              .from(factoryMixBatches)
              .where(
                and(
                  eq(factoryMixBatches.id, sourceBatchId),
                  eq(factoryMixBatches.companyId, companyId),
                  isNull(factoryMixBatches.deletedAt)
                )
              )
              .for("update");
            if (!parent) throw new MixLifecycleRefusal("Upstream mix source for restore is missing.");
            const available = requireMixLifecycleAvailable(parent);
            if (available.lt(weight)) {
              throw new MixLifecycleRefusal("Upstream mix lacks the quantity needed for safe restore.");
            }
            const nextUsed = toMoney(parent.usedKg).plus(weight);
            await tx
              .update(factoryMixBatches)
              .set({
                usedKg: nextUsed.toFixed(3),
                status: nextUsed.eq(toMoney(parent.totalWeightKg)) ? "CLOSED" : parent.status,
                updatedAt: new Date(),
              })
              .where(and(eq(factoryMixBatches.id, parent.id), eq(factoryMixBatches.companyId, companyId)));
          };
          await restoreParentStock(src.sourceBatchId);
        } else {
          throw new MixLifecycleRefusal(
            "Supplier-only mix sources have no provable receipt allocation; generic restore is blocked."
          );
        }
      };
      await restoreSourceStock();
    }
    const [restored] = await tx
      .update(factoryMixBatches)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(factoryMixBatches.id, itemId),
          eq(factoryMixBatches.companyId, companyId),
          isNotNull(factoryMixBatches.deletedAt)
        )
      )
      .returning({ id: factoryMixBatches.id });
    if (!restored) throw new MixLifecycleRefusal("Mix changed during restore. Recheck its current status.");
    return "restored";
  });
  if (result === "not-deleted") {
    return {
      done: true as const,
      value: res.status(409).json({ message: "Mix is not in Deleted Items or belongs to a different company." }),
    };
  }
  return { done: false as const };
}
