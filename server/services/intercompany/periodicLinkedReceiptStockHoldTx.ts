import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelper";
import { restoreHeldInventoryByExactValue } from "../inventory/value-exact-reversal/exactValueInventory";
import { MoneyDecimal } from "../../lib/money";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import { loadLinkedPeriodicSuspensionPlanTx } from "./loadLinkedPeriodicSuspensionPlanTx";

type Plan = Awaited<ReturnType<typeof loadLinkedPeriodicSuspensionPlanTx>>["plan"][number];
export type PeriodicHoldStock = Plan & { canonicalId: number };
type Input = {
  companyId: number;
  receiptId: number;
  day: string;
  version: number;
  locationId: number;
  actor: { userId: string; reason: string };
};
const money = (x: string | number) => new MoneyDecimal(x);
const adapter = createDatabaseStockMovementAdapter();
const source = "intercompany-periodic-stock-hold";
const blocked = (msg: string) => new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_PERIODIC_STOCK", msg);
const data = <T>(result: { rows: unknown[] }) => result.rows as T[];

async function assertPeriodicDate(tx: DbTransaction, input: Input) {
  if (await isPerpetualInventoryActive(tx, input.companyId, input.day)) {
    throw blocked("This company now carries inventory in the ledger; use a reviewed stock and accounting correction.");
  }
  await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId},${input.day}::date)`);
}

async function postMovement(tx: DbTransaction, input: Input, item: Plan, restore: boolean) {
  const grossRate = money(item.grossValue).div(item.quantity).toFixed(6);
  const record = await postStockMovementTx(
    tx,
    {
      companyId: input.companyId,
      stockItemId: item.stockItemId,
      kind: "adjustment",
      quantity: item.quantity,
      unitCost: grossRate,
      ...(restore ? { toLocationId: input.locationId } : { fromLocationId: input.locationId }),
      occurredAt: input.day + "T12:00:00Z",
      source: {
        sourceType: restore ? source + "-restore" : source,
        sourceId: String(input.receiptId),
        idempotencyKey: `${source}:${input.receiptId}:${input.version}:${item.stockItemId}`,
      },
      actor: input.actor,
      // The legacy canonical ledger may omit opening stock. The inventory row
      // was separately locked, valued, and checked; negative stock is intentional.
      allowNegativeStock: !restore,
    },
    adapter
  );
  if (
    record.idempotent ||
    record.movements.length !== 1 ||
    !money(record.value).toDecimalPlaces(2).eq(item.grossValue)
  ) {
    throw blocked("The linked stock movement does not match the original quantity and gross cost.");
  }
  await tx.execute(sql`
    INSERT INTO public.inventory_value_movements
      (company_id, location_id, stock_item_id, source_number, source_type, source_id, movement_date, quantity_delta, value_delta)
    VALUES (${input.companyId},${input.locationId},${item.stockItemId},
      ${`${source}:${input.receiptId}:${input.version}`},${source},${String(input.receiptId)},${input.day}::date,
      ${money(item.quantity)
        .mul(restore ? 1 : -1)
        .toFixed(3)},
      ${money(item.inventoryValue)
        .mul(restore ? 1 : -1)
        .toFixed(2)})
  `);
  return record.movements[0].id;
}

export async function suspendPeriodicLinkedReceiptStockTx(tx: DbTransaction, input: Input) {
  await assertPeriodicDate(tx, input);
  const proof = await loadLinkedPeriodicSuspensionPlanTx(tx, input);
  if (proof.locationId !== input.locationId || input.day < proof.postingDate)
    throw blocked("The receiving location or hold date is invalid.");
  const stock: PeriodicHoldStock[] = [];
  for (const item of proof.plan) {
    // A reviewed receipt reversal may create a negative on-hand balance.
    // reverseInventoryByExactValue records only the incremental shortage in
    // inventory_negative_layers and preserves the stock-cost memory.
    if (proof.evidenceVersion === "linked-receipt-stock-v1") {
      // Standard linked receipts had no dated value row. Add their verified
      // original evidence exactly once so the historical reader can replay
      // both sides of the adjustment rather than showing an artificial gain.
      const original = `linked-periodic-original:${input.receiptId}`;
      await tx.execute(sql`
        INSERT INTO public.inventory_value_movements
          (company_id, location_id, stock_item_id, source_number, source_type, source_id,
            movement_date, quantity_delta, value_delta)
        SELECT ${input.companyId},${input.locationId},${item.stockItemId},${original},'linked-periodic-original',
          ${String(input.receiptId)},${proof.postingDate}::date,${item.quantity},${item.inventoryValue}
        WHERE NOT EXISTS (SELECT 1 FROM public.inventory_value_movements
          WHERE company_id=${input.companyId} AND location_id=${input.locationId} AND stock_item_id=${item.stockItemId}
            AND source_number=${original})
      `);
    }
    // Seed the original pre-receipt cost memory before exact reversal. When
    // the receipt removal takes on-hand below zero, the negative layer must
    // inherit that original memory rather than the rate of later stock usage.
    const memory = await tx.execute(sql`UPDATE public.inventory
      SET average_rate=${item.after.costMemory}
      WHERE company_id=${input.companyId} AND location_id=${input.locationId}
        AND stock_item_id=${item.stockItemId}
        AND quantity=${item.before.quantity} AND total_value=${item.before.totalValue}
      RETURNING id`);
    if (memory.rows.length !== 1) throw blocked("Stock changed before the receipt reversal.");
    const change = await reverseInventoryByExactValue(
      tx,
      input.locationId,
      item.stockItemId,
      Number(item.quantity),
      item.inventoryValue,
      input.companyId,
      `${source}:${input.receiptId}:${input.version}`,
      undefined,
      money(item.inventoryValue).div(item.quantity).toFixed(7)
    );
    if (
      !change ||
      !money(change.valueDelta).eq(money(item.inventoryValue).negated()) ||
      !money(change.newQuantity).eq(item.after.quantity) ||
      !money(change.newTotalValue).eq(item.after.totalValue)
    ) {
      throw blocked("The exact receipt quantity and net cost were not removed.");
    }
    const fixed = await tx.execute(sql`UPDATE public.inventory SET average_rate=${item.after.costMemory}
      WHERE company_id=${input.companyId} AND location_id=${input.locationId} AND stock_item_id=${item.stockItemId}
        AND quantity=${item.after.quantity} AND total_value=${item.after.totalValue} RETURNING id`);
    if (fixed.rows.length !== 1) throw blocked("Stock changed during suspension.");
    stock.push({ ...item, canonicalId: await postMovement(tx, input, item, false) });
  }
  return stock;
}

export async function restorePeriodicLinkedReceiptStockTx(
  tx: DbTransaction,
  input: Input,
  suspension: { day: string; stock: PeriodicHoldStock[] }
) {
  await assertPeriodicDate(tx, input);
  if (input.day < suspension.day || !suspension.stock.length)
    throw blocked("The suspension date or stock proof is incomplete.");
  const count = data<{ n: number }>(
    await tx.execute(sql`
    SELECT count(*)::int n FROM public.intercompany_destination_receipt_items WHERE receipt_id=${input.receiptId}
  `)
  )[0]?.n;
  if (count !== suspension.stock.length || new Set(suspension.stock.map((item) => item.stockItemId)).size !== count) {
    throw blocked("The suspended stock does not cover the full receipt.");
  }
  const restored = [];
  for (const item of [...suspension.stock].sort((a, b) => a.stockItemId - b.stockItemId)) {
    const matching = await tx.execute(sql`
      SELECT i.id FROM public.inventory i
      JOIN public.intercompany_destination_receipt_items ri ON ri.receipt_id=${input.receiptId}
        AND ri.stock_item_id=i.stock_item_id AND ri.canonical_movement_id=${item.movementId}
        AND ri.quantity=${item.quantity} AND ri.value_moved=${item.grossValue}
      JOIN public.canonical_stock_movements m ON m.id=${item.canonicalId} AND m.company_id=i.company_id
        AND m.location_id=i.location_id AND m.stock_item_id=i.stock_item_id
        AND m.source_type=${source} AND m.source_id=${String(input.receiptId)}
        AND m.quantity_delta=-ri.quantity AND round(-m.quantity_delta*m.unit_cost,2)=ri.value_moved
      WHERE i.company_id=${input.companyId} AND i.location_id=${input.locationId} AND i.stock_item_id=${item.stockItemId}
        AND i.quantity=${item.after.quantity} AND i.total_value=${item.after.totalValue} AND i.average_rate=${item.after.costMemory}
        AND NOT EXISTS (SELECT 1 FROM public.canonical_stock_movements later
          WHERE later.company_id=i.company_id AND later.location_id=i.location_id AND later.stock_item_id=i.stock_item_id AND later.id>m.id)
      FOR UPDATE OF i
    `);
    if (matching.rows.length !== 1)
      throw blocked("Stock changed while suspended; review the receiving shop before restoring.");
    // Undo this hold, not a fresh purchase. Restore the archived net value
    // without re-averaging an unrelated shortage or settling its FIFO layers.
    const received = await restoreHeldInventoryByExactValue(
      tx,
      { companyId: input.companyId, locationId: input.locationId, stockItemId: item.stockItemId },
      Number(item.quantity),
      item.inventoryValue,
      `${source}:${input.receiptId}:${input.version - 1}`
    );
    if (
      !money(received.valueDelta).eq(item.inventoryValue) ||
      !money(received.newQuantity).eq(item.before.quantity) ||
      !money(received.newTotalValue).eq(item.before.totalValue)
    ) {
      throw blocked("Restoring the receipt would change its verified inventory cost.");
    }
    const fixed = await tx.execute(sql`UPDATE public.inventory SET average_rate=${item.before.costMemory}
      WHERE company_id=${input.companyId} AND location_id=${input.locationId} AND stock_item_id=${item.stockItemId}
        AND quantity=${item.before.quantity} AND total_value=${item.before.totalValue} RETURNING id`);
    if (fixed.rows.length !== 1) throw blocked("Stock changed during restoration.");
    restored.push({ ...item, restoredCanonicalId: await postMovement(tx, input, item, true) });
  }
  return restored;
}
