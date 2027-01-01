import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { inventoryValueMovements, salesItems, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { reverseInventoryByExactValue } from "../../../inventoryHelper";
import { MoneyDecimal, sumMoney, toMoney } from "../../../lib/money";
import { postInventoryMovementJournalTx } from "../../accounting/perpetualInventory/inventoryMovementJournal";
import { writeAuditEvent } from "../../audit";
import { canonicalStockMovements } from "../canonicalStockMovementTables";
import { createDatabaseStockMovementAdapter } from "../databaseStockMovementAdapter";
import { postStockMovementTx } from "../stockMovementIntegrityService";
import { bookSaleCost, type CorrectionActor } from "./bookSaleCost";

export interface SilentEntry {
  companyId: number;
  operationId: string;
  /** What the review found. Anything else means the entry changed, and nothing is removed. */
  lines: number;
  quantity: string;
}

type Evidence = typeof inventoryValueMovements.$inferSelect;
const adapter = createDatabaseStockMovementAdapter();

async function readEntry(tx: DbTransaction, entry: SilentEntry): Promise<Evidence[]> {
  const rows = await tx
    .select()
    .from(inventoryValueMovements)
    .where(
      and(
        eq(inventoryValueMovements.companyId, entry.companyId),
        eq(inventoryValueMovements.sourceType, "silent-production"),
        eq(inventoryValueMovements.sourceId, entry.operationId)
      )
    )
    .orderBy(inventoryValueMovements.stockItemId);
  const reviewed =
    rows.length === entry.lines &&
    sumMoney(rows.map((row) => row.quantityDelta)).eq(entry.quantity) &&
    rows.every((row) => toMoney(row.valueDelta).isZero() && toMoney(row.quantityDelta).gt(0));
  if (!reviewed) throw new Error("silent-entry-changed-since-review");
  return rows;
}

/** The newest sale of the item since the entry: it took the last bale, at a cost the free bales had lowered. */
async function latestSaleSince(tx: DbTransaction, companyId: number, line: Evidence, locationId: number) {
  const [sale] = await tx
    .select({ line: salesItems })
    .from(salesItems)
    .innerJoin(vouchers, eq(vouchers.id, salesItems.voucherId))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.locationId, locationId),
        eq(salesItems.stockItemId, line.stockItemId ?? 0),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        gt(vouchers.createdAt, line.createdAt ?? sql`now()`)
      )
    )
    .orderBy(desc(vouchers.createdAt), desc(salesItems.id))
    .limit(1);
  if (!sale || sale.line.valueMoved === null)
    throw new Error("silent-entry-no-sale-for-item", { cause: { id: line.stockItemId } });
  return sale.line;
}

async function reverseMovementRecord(tx: DbTransaction, entry: SilentEntry, line: Evidence, actor: CorrectionActor) {
  const [original] = await tx
    .select({ id: canonicalStockMovements.id, unitCost: canonicalStockMovements.unitCost })
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, entry.companyId),
        eq(canonicalStockMovements.sourceType, "silent_production"),
        eq(canonicalStockMovements.sourceId, entry.operationId),
        eq(canonicalStockMovements.stockItemId, line.stockItemId ?? 0)
      )
    );
  if (!original) throw new Error("silent-entry-no-movement-for-item", { cause: { id: line.stockItemId } });
  await postStockMovementTx(
    tx,
    {
      companyId: entry.companyId,
      stockItemId: line.stockItemId ?? 0,
      kind: "reversal",
      quantity: toMoney(line.quantityDelta).toFixed(),
      unitCost: String(original.unitCost),
      fromLocationId: line.locationId,
      occurredAt: new Date().toISOString(),
      source: {
        sourceType: "silent_production_reversal",
        sourceId: entry.operationId,
        idempotencyKey: `silent-production-reversal:${entry.companyId}:${entry.operationId}:${line.stockItemId}`,
      },
      actor,
      // The stock row was already checked and written above.
      allowNegativeStock: true,
      reversalOfMovementId: Number(original.id),
    },
    adapter
  );
}

/** Takes one line back out and returns what it left on an emptied item, which its last sale then carries. */
async function removeLine(tx: DbTransaction, entry: SilentEntry, line: Evidence, actor: CorrectionActor) {
  const { stockItemId, locationId } = line;
  if (!stockItemId || !locationId) throw new Error("silent-entry-changed-since-review");
  const quantity = toMoney(line.quantityDelta).toNumber();
  const left = await reverseInventoryByExactValue(tx, locationId, stockItemId, quantity, 0, entry.companyId);
  if (!left || toMoney(left.newQuantity).lt(0))
    throw new Error("silent-entry-stock-already-used", { cause: { id: stockItemId } });
  const rest = toMoney(left.newTotalValue);
  if (!toMoney(left.newQuantity).isZero() || rest.isZero()) return new MoneyDecimal(0);
  const sale = await latestSaleSince(tx, entry.companyId, line, locationId);
  await reverseInventoryByExactValue(tx, locationId, stockItemId, 0, rest.toFixed(2), entry.companyId);
  await bookSaleCost(tx, entry.companyId, sale, toMoney(sale.valueMoved).plus(rest), actor);
  return rest;
}

/**
 * Takes back a silent production entry that was entered at no cost. The goods
 * leave at no cost too, so the stock value stays what it was. Runs once.
 */
export async function removeSilentProductionTx(tx: DbTransaction, entry: SilentEntry, actor: CorrectionActor) {
  const undo = {
    companyId: entry.companyId,
    sourceType: "silent-consumption",
    sourceId: `undo-${entry.operationId.slice(0, 8)}`,
  };
  const [done] = await tx
    .select({ id: inventoryValueMovements.id })
    .from(inventoryValueMovements)
    .where(
      and(
        eq(inventoryValueMovements.companyId, undo.companyId),
        eq(inventoryValueMovements.sourceType, undo.sourceType),
        eq(inventoryValueMovements.sourceId, undo.sourceId)
      )
    )
    .limit(1);
  if (done) return null;
  const rows = await readEntry(tx, entry);
  const movedToSales = [];
  for (const line of rows) {
    movedToSales.push(await removeLine(tx, entry, line, actor));
    await reverseMovementRecord(tx, entry, line, actor);
  }
  await postInventoryMovementJournalTx(tx, {
    ...undo,
    // Dated with the entry it takes back, so no day shows goods that were not there.
    date: rows[0].movementDate,
    reference: `Production ${entry.operationId.slice(0, 8)}`,
    lines: rows.map((line) => ({
      stockItemId: line.stockItemId,
      locationId: line.locationId,
      valueDelta: "0",
      quantityDelta: toMoney(line.quantityDelta).negated().toFixed(3),
    })),
    offsetAccountCode: "INVENTORY_ADJUSTMENT",
    narration: "Silent production taken back",
    actor,
  });
  const result = { lines: rows.length, quantity: entry.quantity, movedToSales: sumMoney(movedToSales).toFixed(2) };
  await writeAuditEvent(
    {
      ...actor,
      companyId: entry.companyId,
      action: "delete",
      tableName: "inventory_value_movements",
      recordId: Number(rows[0].id),
      recordIdentifier: rows[0].sourceNumber ?? entry.operationId,
      changes: {
        removed: { old: rows.map((r) => [r.stockItemId, r.quantityDelta]), new: null },
        result: { new: result },
      },
    },
    tx
  );
  return result;
}
