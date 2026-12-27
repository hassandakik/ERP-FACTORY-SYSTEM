import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { factoryRawStock, factoryMixBatches } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import { MixLifecycleRefusal, requireMixLifecycleAvailable } from "../../factory/mixLifecycle";
import type Decimal from "decimal.js";

/** Takes a restored mix's kilos out of the container stock or upstream mix they came from; anything unproven is refused. */
export async function consumeRestoredSourceTx(
  tx: DbTransaction,
  src: { containerId: number | null; sourceType: string | null; sourceBatchId: number | null },
  companyId: number,
  weight: Decimal
) {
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
}
