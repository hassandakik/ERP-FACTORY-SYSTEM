// Extracted from ./restore.ts
import { utcToday } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { toMoney } from "../../../lib/money";
import { factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { eq, and, isNotNull } from "drizzle-orm";
import { MixLifecycleRefusal, requireMixDeletionSafe } from "../../../services/factory/mixLifecycle";
import { isPerpetualInventoryActive } from "../../../services/accounting/perpetualInventory/cutover";
import type { Response } from "express";
import { consumeRestoredSourceTx } from "../../../services/admin/deleted-items/consumeRestoredMixSource";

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
      await consumeRestoredSourceTx(tx, src, companyId, weight);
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
