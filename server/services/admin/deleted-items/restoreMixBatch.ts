import { db } from "../../../db";
import { factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { and, eq, isNotNull } from "drizzle-orm";
import { requireMixDeletionSafe, MixLifecycleRefusal } from "../../factory/mixLifecycle";
import { isPerpetualInventoryActive } from "../../accounting/perpetualInventory/cutover";
import { businessToday } from "../../../lib/dateUtils";
import { toMoney } from "../../../lib/money";
import { consumeRestoredSourceTx } from "./consumeRestoredMixSource";

interface RestoreMixBatchInput {
  itemId: number;
  companyId: number;
}

export function restoreMixBatch({ itemId, companyId }: RestoreMixBatchInput) {
  return db.transaction(async (tx) => {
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
    if (await isPerpetualInventoryActive(tx, companyId, businessToday())) {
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
}
