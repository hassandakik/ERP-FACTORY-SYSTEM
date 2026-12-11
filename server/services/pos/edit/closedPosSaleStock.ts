import { and, eq, sql } from "drizzle-orm";
import { stockItems, inventory } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { adjustInventory } from "../../../inventoryHelper";
import { inventoryQuantity, inventoryUnitCost } from "../../../lib/inventoryMath";
import { toMoney } from "../../../lib/money";
import { restoreInventoryByExactValue } from "../../inventory/value-exact-reversal/exactValueInventory";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";
import { ClosedPosPriceError } from "@shared/closedPosPriceCorrection";
import { closedSaleReturnValue, type ClosedSalePlanLine, type ClosedSaleLine } from "@shared/closedPosSaleCorrection";
import { baleMirrorMovementRefusal } from "../../accounting/perpetualInventory/cutoverRefusal";

const adapter = createDatabaseStockMovementAdapter();
export type ValuedClosedLine = ClosedSalePlanLine & {
  costDelta: string;
  reliefDelta: string;
  next: ClosedSaleLine | null;
};
/** Only the actual quantity difference moves stock. Unchanged items retain
 * their historical cost even when the sale is repriced or another item changes. */
export async function valueClosedSaleChanges(
  tx: DbTransaction,
  input: {
    companyId: number;
    locationId: number;
    originalId: number;
    revision: number;
    date: string;
    lines: ClosedSalePlanLine[];
    canSellNegativeStock: boolean;
    actor: { userId: string; username: string };
  }
): Promise<ValuedClosedLine[]> {
  const { companyId, locationId, originalId, revision, lines } = input;
  const changed = lines.filter((l) => !toMoney(l.quantityDelta).isZero()).map((l) => l.stockItemId);
  const mirror = changed.length ? await baleMirrorMovementRefusal(tx, companyId, changed, "pos-sale-edit") : null;
  if (mirror)
    throw new ClosedPosPriceError(String(mirror.body.message ?? "Factory mirror stock cannot be corrected here"));
  const result: ValuedClosedLine[] = [];
  // Deterministic inventory lock order; both valuation and canonical evidence
  // are inside the same financial posting transaction.
  for (const l of lines) {
    const old = l.previous,
      q = toMoney(l.quantityDelta);
    let cost = toMoney(old?.totalCost ?? 0),
      relief = old?.valueMoved == null ? null : toMoney(old.valueMoved);
    let costDelta = toMoney(0),
      reliefDelta = toMoney(0);
    if (!q.isZero()) {
      if (old && (relief === null || relief.lt(0) || cost.lt(0)))
        throw new ClosedPosPriceError("Original stock cost is not exact; reviewed correction required");
      const [item] = await tx
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.id, l.stockItemId), eq(stockItems.companyId, companyId)))
        .limit(1);
      if (!item || item.deletedAt || (!item.active && q.gt(0)))
        throw new ClosedPosPriceError("Stock item is not available in this company");
      const sourceId = `${originalId}:${revision}:${l.stockItemId}`;
      // Serialize missing-row receipts as well as ordinary existing-row locks.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${"closed-pos-stock:" + companyId + ":" + locationId + ":" + l.stockItemId}))`
      );
      if (q.gt(0)) {
        const [stock] = await tx
          .select()
          .from(inventory)
          .where(
            and(
              eq(inventory.companyId, companyId),
              eq(inventory.locationId, locationId),
              eq(inventory.stockItemId, l.stockItemId)
            )
          )
          .for("update");
        if (!input.canSellNegativeStock && toMoney(stock?.quantity ?? 0).lt(q))
          throw new ClosedPosPriceError("Insufficient stock for corrected quantity");
        const issued = await adjustInventory(
          tx,
          locationId,
          l.stockItemId,
          q.negated().toNumber(),
          companyId,
          undefined,
          "closed-pos-correction",
          originalId
        );
        reliefDelta = toMoney(issued.valueDelta).negated();
        if (reliefDelta.lt(0)) throw new ClosedPosPriceError("Stock value anomaly requires review");
        costDelta = reliefDelta;
      } else {
        if (!old || relief === null) throw new ClosedPosPriceError("No exact historical issue to restore");
        const qty = q.abs().toFixed(3);
        const returned = closedSaleReturnValue(qty, old.quantity, relief.toFixed(2));
        const commercial = closedSaleReturnValue(qty, old.quantity, cost.toFixed(2));
        const restored = await restoreInventoryByExactValue(
          tx,
          companyId,
          locationId,
          l.stockItemId,
          q.abs().toNumber(),
          returned
        );
        if (!toMoney(restored.valueDelta).eq(returned)) throw new ClosedPosPriceError("Exact stock restore failed");
        const newQty = toMoney(restored.newQuantity),
          newValue = toMoney(restored.newTotalValue);
        if (
          (newQty.isZero() && !newValue.isZero()) ||
          (newQty.gt(0) && newValue.lt(0)) ||
          (newQty.lt(0) && newValue.gt(0))
        )
          throw new ClosedPosPriceError(
            "Stock restoration would leave a valuation residue; review shortage settlement first"
          );
        reliefDelta = toMoney(returned).negated();
        costDelta = toMoney(commercial).negated();
      }
      await postStockMovementTx(
        tx,
        {
          companyId,
          stockItemId: l.stockItemId,
          kind: q.gt(0) ? "issue" : "receipt",
          quantity: inventoryQuantity(q.abs()),
          unitCost: inventoryUnitCost(reliefDelta.abs().dividedBy(q.abs())),
          ...(q.gt(0) ? { fromLocationId: locationId } : { toLocationId: locationId }),
          occurredAt: input.date + "T12:00:00.000Z",
          source: {
            sourceType: "closed-pos-correction",
            sourceId,
            idempotencyKey: "closed-pos-correction:" + companyId + ":" + sourceId,
          },
          actor: input.actor,
          allowNegativeStock: true,
        },
        adapter
      );
      cost = cost.plus(costDelta);
      relief = (relief ?? toMoney(0)).plus(reliefDelta);
    }
    const next = toMoney(l.quantity).gt(0)
      ? {
          id: old?.id ?? 0,
          stockItemId: l.stockItemId,
          quantity: l.quantity,
          sellingPrice: l.sellingPrice,
          totalSales: l.totalSales,
          totalCost: cost.toFixed(2),
          valueMoved: relief?.toFixed(2) ?? null,
        }
      : null;
    result.push({ ...l, costDelta: costDelta.toFixed(2), reliefDelta: reliefDelta.toFixed(2), next });
  }
  return result;
}
