import { and, eq, sql } from "drizzle-orm";
import { inventory, inventoryValueMovements, vouchers } from "@shared/schema";
import { allocateTransferChargeCosts } from "@shared/stockTransferChargeAllocation";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { lockInventoryRow } from "../../../storage/inventoryRowLock";
import { canonicalStockMovementAdapter } from "../../../storage/stock-ops/applyStockTransferInventoryTx";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { postStockMovementTx } from "../stockMovementIntegrityService";
import { restoreIssuedValueTx, reverseReceivedValueTx } from "../value-exact-reversal/valueExactReversal";
import type { NormalizedStockTransferCharges } from "../stockTransferChargePosting";
import {
  buildChargeCorrectionLines,
  CHARGE_CORRECTION_MODULE,
  stockChargeConflict,
  type StockChargeSnapshot,
} from "../stockTransferChargeLifecycleState";

import { stockChargeJournalDescription } from "./chargeJournalDescriptions";

const ZERO = new MoneyDecimal(0);
type Dec = ReturnType<typeof toMoney>;
export type ChargedTransferItem = {
  stockItemId: number;
  sourceLocationId: number;
  quantity: string;
  valueMoved: string;
};

export interface ChargeCorrectionContext {
  companyId: number;
  transferId: number;
  reference: string;
  userId: string;
  locationId: number;
  date: string;
  revision: number;
  action: "revise" | "reverse";
}

export function allocationByItem(items: ChargedTransferItem[], charges: NormalizedStockTransferCharges) {
  const total = charges.reduce((sum, charge) => sum.plus(charge.amountUsd), ZERO);
  const plan = allocateTransferChargeCosts(
    items.map((item) => ({
      itemId: item.stockItemId,
      sourceId: item.sourceLocationId,
      quantity: item.quantity,
      sourceValue: item.valueMoved,
    })),
    total.toFixed(2)
  );
  if (!plan) throw stockChargeConflict("The order's original source values are incomplete.");
  const byItem = new Map<number, Dec>();
  for (const row of plan.lines) byItem.set(row.itemId, (byItem.get(row.itemId) ?? ZERO).plus(row.chargeValue));
  return byItem;
}

export async function postChargeCorrectionJournal(
  tx: DbTransaction,
  ctx: ChargeCorrectionContext,
  previous: NormalizedStockTransferCharges,
  next: NormalizedStockTransferCharges
): Promise<{ id: number | null; number: string }> {
  const lines = buildChargeCorrectionLines(previous, next);
  if (lines.length === 0) return { id: null, number: `STO-CHARGES-${ctx.transferId}-${ctx.revision}` };
  const { voucher, replayed } = await postErpVoucherTx(tx, {
    companyId: ctx.companyId,
    voucherType: "Journal",
    voucherDate: ctx.date,
    locationId: ctx.locationId,
    currency: "USD",
    exchangeRate: "1",
    lines,
    description: stockChargeJournalDescription(ctx.reference, ctx.action),
    source: { type: "stock-transfer-order-charge-correction", id: ctx.transferId, revision: ctx.revision },
    actor: { userId: ctx.userId, username: ctx.userId },
  });
  if (replayed) throw stockChargeConflict("This correction journal already exists.");
  // Seal the complete document after the central writer has inserted its entries.
  await tx
    .update(vouchers)
    .set({ sourceModule: CHARGE_CORRECTION_MODULE })
    .where(and(eq(vouchers.id, voucher.id), eq(vouchers.companyId, ctx.companyId)));
  return { id: voucher.id, number: voucher.voucherNumber };
}

async function recordMovement(
  tx: DbTransaction,
  ctx: ChargeCorrectionContext,
  number: string,
  itemId: number,
  locationId: number,
  quantity: Dec,
  delta: Dec
) {
  if (quantity.isZero() && delta.isZero()) return;
  await tx.insert(inventoryValueMovements).values({
    companyId: ctx.companyId,
    stockItemId: itemId,
    locationId,
    movementDate: ctx.date,
    sourceId: `${ctx.transferId}:${ctx.revision}`,
    sourceNumber: number,
    sourceType: "stock-transfer-order-charge-correction",
    quantityDelta: quantity.toFixed(3),
    valueDelta: delta.toFixed(2),
  });
}

/** Apply landed-cost-only valuation and write its dated evidence in the same transaction. */
export async function writeStockChargeValueMovementTx(
  tx: DbTransaction,
  row: Pick<StockChargeSnapshot, "rowId" | "quantity" | "value">,
  delta: Dec,
  evidence: Omit<typeof inventoryValueMovements.$inferInsert, "quantityDelta" | "valueDelta">
) {
  if (delta.isZero()) return;
  const next = toMoney(row.value).plus(delta);
  if (next.lt(0) || !toMoney(row.quantity).gt(0))
    throw stockChargeConflict("The charge would leave invalid stock value.");
  const [updated] = await tx
    .update(inventory)
    .set({
      totalValue: next.toFixed(2),
      averageRate: next.div(row.quantity).toFixed(7),
      lastUpdated: sql`clock_timestamp()`,
    })
    .where(and(eq(inventory.id, row.rowId), eq(inventory.companyId, evidence.companyId)))
    .returning({ id: inventory.id });
  if (!updated) throw stockChargeConflict("Could not update the matching stock row for the charge.");
  await tx.insert(inventoryValueMovements).values({ ...evidence, quantityDelta: "0", valueDelta: delta.toFixed(2) });
}

export async function reviseChargeInventoryTx(
  tx: DbTransaction,
  ctx: ChargeCorrectionContext,
  number: string,
  snapshot: StockChargeSnapshot[],
  previous: Map<number, Dec>,
  next: Map<number, Dec>
) {
  for (const row of snapshot) {
    const delta = (next.get(row.itemId) ?? ZERO).minus(previous.get(row.itemId) ?? ZERO);
    await writeStockChargeValueMovementTx(tx, row, delta, {
      companyId: ctx.companyId,
      stockItemId: row.itemId,
      locationId: ctx.locationId,
      movementDate: ctx.date,
      sourceId: `${ctx.transferId}:${ctx.revision}`,
      sourceNumber: number,
      sourceType: "stock-transfer-order-charge-correction",
    });
  }
}

export async function lockReversalLocations(tx: DbTransaction, destinationId: number, items: ChargedTransferItem[]) {
  const locations = new Map<string, { id: number; itemId: number }>();
  for (const line of items) {
    for (const id of [line.sourceLocationId, destinationId]) {
      locations.set(`${id}:${line.stockItemId}`, { id, itemId: line.stockItemId });
    }
  }
  for (const { id, itemId } of Array.from(locations.values()).sort((a, b) => a.id - b.id || a.itemId - b.itemId)) {
    const row = await lockInventoryRow(tx, id, itemId);
    if (row && toMoney(row.quantity).lt(0))
      throw stockChargeConflict("Clear stock shortages before reversing this order.");
  }
}

export async function reverseChargedTransferInventoryTx(
  tx: DbTransaction,
  ctx: ChargeCorrectionContext,
  number: string,
  snapshot: StockChargeSnapshot[],
  items: ChargedTransferItem[],
  charges: Map<number, Dec>
) {
  const totals = new Map<number, { quantity: Dec; value: Dec }>();
  for (const line of items) {
    const total = totals.get(line.stockItemId) ?? { quantity: ZERO, value: ZERO };
    totals.set(line.stockItemId, {
      quantity: total.quantity.plus(line.quantity),
      value: total.value.plus(line.valueMoved),
    });
  }
  for (const row of snapshot) {
    const total = totals.get(row.itemId);
    if (!total) throw stockChargeConflict("The reversal cannot match all destination items.");
    const incoming = total.value.plus(charges.get(row.itemId) ?? ZERO);
    const currentQty = toMoney(row.quantity);
    const currentValue = toMoney(row.value);
    if (
      currentQty.lt(total.quantity) ||
      currentValue.lt(incoming) ||
      (currentQty.eq(total.quantity) && !currentValue.eq(incoming))
    ) {
      throw stockChargeConflict("There is not enough matching quantity and value to reverse this order.");
    }
    const reversed = await reverseReceivedValueTx(tx, {
      companyId: ctx.companyId,
      locationId: ctx.locationId,
      stockItemId: row.itemId,
      quantity: total.quantity,
      value: incoming,
    });
    if (!reversed.eq(incoming.negated())) throw stockChargeConflict("The destination reversal did not reconcile.");
    await recordMovement(tx, ctx, number, row.itemId, ctx.locationId, total.quantity.negated(), reversed);
  }
  for (const line of items) {
    const value = toMoney(line.valueMoved);
    const quantity = toMoney(line.quantity);
    const restored = await restoreIssuedValueTx(tx, {
      companyId: ctx.companyId,
      locationId: line.sourceLocationId,
      stockItemId: line.stockItemId,
      quantity,
      value,
    });
    if (!restored.eq(value)) throw stockChargeConflict("The original source value could not be restored exactly.");
    await recordMovement(tx, ctx, number, line.stockItemId, line.sourceLocationId, quantity, restored);
    await postStockMovementTx(
      tx,
      {
        companyId: ctx.companyId,
        stockItemId: line.stockItemId,
        kind: "transfer",
        quantity: quantity.toFixed(3),
        unitCost: value.div(quantity).toFixed(7),
        fromLocationId: ctx.locationId,
        toLocationId: line.sourceLocationId,
        occurredAt: new Date().toISOString(),
        allowNegativeStock: true,
        source: {
          sourceType: "stock-transfer-order-charge-reversal",
          sourceId: String(ctx.transferId),
          idempotencyKey: `sto-charge-reverse:${ctx.transferId}:${line.sourceLocationId}:${line.stockItemId}`,
        },
      },
      canonicalStockMovementAdapter
    );
  }
}
