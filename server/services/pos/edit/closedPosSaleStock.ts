import { and, eq, sql } from "drizzle-orm";
import { stockItems, inventory } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { adjustInventory } from "../../../inventoryHelper";
import { inventoryQuantity, inventoryUnitCost } from "../../../lib/inventoryMath";
import { toMoney } from "../../../lib/money";
import {
  restoreInventoryByExactValue,
  type ExactInventoryRestoreResult,
} from "../../inventory/value-exact-reversal/exactValueInventory";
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
type Money = ReturnType<typeof toMoney>;
type ValuationInput = {
  companyId: number;
  locationId: number;
  originalId: number;
  revision: number;
  date: string;
  lines: ClosedSalePlanLine[];
  canSellNegativeStock: boolean;
  actor: { userId: string; username: string };
};
type LineValuation = { cost: Money; relief: Money | null; costDelta: Money; reliefDelta: Money };
type StockDelta = { costDelta: Money; reliefDelta: Money };

async function refuseMirrorStockChanges(tx: DbTransaction, companyId: number, lines: ClosedSalePlanLine[]) {
  const changed = lines.filter((l) => !toMoney(l.quantityDelta).isZero()).map((l) => l.stockItemId);
  const mirror = changed.length ? await baleMirrorMovementRefusal(tx, companyId, changed, "pos-sale-edit") : null;
  if (mirror)
    throw new ClosedPosPriceError(String(mirror.body.message ?? "Factory mirror stock cannot be corrected here"));
}
async function assertStockItemAvailable(tx: DbTransaction, companyId: number, stockItemId: number, q: Money) {
  const [item] = await tx
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.id, stockItemId), eq(stockItems.companyId, companyId)))
    .limit(1);
  if (!item || item.deletedAt || (!item.active && q.gt(0)))
    throw new ClosedPosPriceError("Stock item is not available in this company");
}
async function issueClosedSaleStock(
  tx: DbTransaction,
  input: ValuationInput,
  stockItemId: number,
  q: Money
): Promise<StockDelta> {
  const { companyId, locationId } = input;
  const [stock] = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, companyId),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, stockItemId)
      )
    )
    .for("update");
  if (!input.canSellNegativeStock && toMoney(stock?.quantity ?? 0).lt(q))
    throw new ClosedPosPriceError("Insufficient stock for corrected quantity");
  const issued = await adjustInventory(
    tx,
    locationId,
    stockItemId,
    q.negated().toNumber(),
    companyId,
    undefined,
    "closed-pos-correction",
    input.originalId
  );
  const reliefDelta = toMoney(issued.valueDelta).negated();
  if (reliefDelta.lt(0)) throw new ClosedPosPriceError("Stock value anomaly requires review");
  return { costDelta: reliefDelta, reliefDelta };
}
function assertNoValuationResidue(restored: ExactInventoryRestoreResult) {
  const newQty = toMoney(restored.newQuantity),
    newValue = toMoney(restored.newTotalValue);
  if ((newQty.isZero() && !newValue.isZero()) || (newQty.gt(0) && newValue.lt(0)) || (newQty.lt(0) && newValue.gt(0)))
    throw new ClosedPosPriceError(
      "Stock restoration would leave a valuation residue; review shortage settlement first"
    );
}
async function restoreClosedSaleStock(
  tx: DbTransaction,
  input: ValuationInput,
  l: ClosedSalePlanLine,
  v: { q: Money; cost: Money; relief: Money | null }
): Promise<StockDelta> {
  const old = l.previous,
    { q, cost, relief } = v;
  if (!old || relief === null) throw new ClosedPosPriceError("No exact historical issue to restore");
  const qty = q.abs().toFixed(3);
  const returned = closedSaleReturnValue(qty, old.quantity, relief.toFixed(2));
  const commercial = closedSaleReturnValue(qty, old.quantity, cost.toFixed(2));
  const restored = await restoreInventoryByExactValue(
    tx,
    input.companyId,
    input.locationId,
    l.stockItemId,
    q.abs().toNumber(),
    returned
  );
  if (!toMoney(restored.valueDelta).eq(returned)) throw new ClosedPosPriceError("Exact stock restore failed");
  assertNoValuationResidue(restored);
  return { reliefDelta: toMoney(returned).negated(), costDelta: toMoney(commercial).negated() };
}
async function recordClosedSaleMovement(
  tx: DbTransaction,
  input: ValuationInput,
  movement: { stockItemId: number; sourceId: string; q: Money; reliefDelta: Money }
) {
  const { companyId, locationId } = input;
  const { stockItemId, sourceId, q, reliefDelta } = movement;
  await postStockMovementTx(
    tx,
    {
      companyId,
      stockItemId,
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
}
async function moveClosedSaleStock(
  tx: DbTransaction,
  input: ValuationInput,
  l: ClosedSalePlanLine,
  v: { q: Money; cost: Money; relief: Money | null }
): Promise<LineValuation> {
  const { companyId, locationId } = input;
  const old = l.previous,
    { q, cost, relief } = v;
  if (old && (relief === null || relief.lt(0) || cost.lt(0)))
    throw new ClosedPosPriceError("Original stock cost is not exact; reviewed correction required");
  await assertStockItemAvailable(tx, companyId, l.stockItemId, q);
  const sourceId = `${input.originalId}:${input.revision}:${l.stockItemId}`;
  // Serialize missing-row receipts as well as ordinary existing-row locks.
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${"closed-pos-stock:" + companyId + ":" + locationId + ":" + l.stockItemId}))`
  );
  const { costDelta, reliefDelta } = q.gt(0)
    ? await issueClosedSaleStock(tx, input, l.stockItemId, q)
    : await restoreClosedSaleStock(tx, input, l, v);
  await recordClosedSaleMovement(tx, input, { stockItemId: l.stockItemId, sourceId, q, reliefDelta });
  return {
    cost: cost.plus(costDelta),
    relief: (relief ?? toMoney(0)).plus(reliefDelta),
    costDelta,
    reliefDelta,
  };
}
function nextClosedSaleLine(l: ClosedSalePlanLine, valuation: LineValuation): ClosedSaleLine | null {
  if (!toMoney(l.quantity).gt(0)) return null;
  return {
    id: l.previous?.id ?? 0,
    stockItemId: l.stockItemId,
    quantity: l.quantity,
    sellingPrice: l.sellingPrice,
    totalSales: l.totalSales,
    totalCost: valuation.cost.toFixed(2),
    valueMoved: valuation.relief?.toFixed(2) ?? null,
  };
}
async function valueClosedSaleLine(
  tx: DbTransaction,
  input: ValuationInput,
  l: ClosedSalePlanLine
): Promise<ValuedClosedLine> {
  const old = l.previous,
    q = toMoney(l.quantityDelta);
  const cost = toMoney(old?.totalCost ?? 0),
    relief = old?.valueMoved == null ? null : toMoney(old.valueMoved);
  const valuation: LineValuation = q.isZero()
    ? { cost, relief, costDelta: toMoney(0), reliefDelta: toMoney(0) }
    : await moveClosedSaleStock(tx, input, l, { q, cost, relief });
  const next = nextClosedSaleLine(l, valuation);
  return {
    ...l,
    costDelta: valuation.costDelta.toFixed(2),
    reliefDelta: valuation.reliefDelta.toFixed(2),
    next,
  };
}
/** Only the actual quantity difference moves stock. Unchanged items retain
 * their historical cost even when the sale is repriced or another item changes. */
export async function valueClosedSaleChanges(tx: DbTransaction, input: ValuationInput): Promise<ValuedClosedLine[]> {
  await refuseMirrorStockChanges(tx, input.companyId, input.lines);
  const result: ValuedClosedLine[] = [];
  // Deterministic inventory lock order; both valuation and canonical evidence
  // are inside the same financial posting transaction.
  for (const l of input.lines) result.push(await valueClosedSaleLine(tx, input, l));
  return result;
}
