import { and, eq, sql, isNull } from "drizzle-orm";
import { inventory, locations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { allocateCents, toMoney, sumMoney, MoneyDecimal } from "../../lib/money";
import { setInventoryValuationTx } from "../inventory/inventory-balance-writes/inventoryBalanceWrites";
import { sourceRefuse } from "../accounting/managementSourceRevisions";

export type ReviewedAllocation = { stockItemId: number; locationId: number; quantity: string };
export type ReviewedAllocationEvidence = ReviewedAllocation & { valueDelta: string };
type Money = ReturnType<typeof toMoney>;

export function exactAmount(raw: unknown, dp: number) {
  if (typeof raw !== "string" || !/^\d+(\.\d+)?$/.test(raw) || raw.length > 20)
    sourceRefuse("Enter a non-negative exact amount.");
  const d = new MoneyDecimal(raw as string);
  if (!d.eq(d.toDecimalPlaces(dp))) sourceRefuse("Invalid amount precision.");
  return d;
}

type RevaluedItem = { stockItemId: number; quantity: Money; share: Money };
type RevaluationInput = {
  companyId: number;
  date: string;
  sourceType: string;
  sourceId: string;
  sourceNumber: string;
  items: RevaluedItem[];
  allocations: readonly ReviewedAllocation[];
};
type InventoryRow = typeof inventory.$inferSelect;
type RevaluationContext = { balances: InventoryRow[]; owned: Set<number> };

function indexReviewedAllocations(items: readonly RevaluedItem[], allocations: readonly ReviewedAllocation[]) {
  const itemIds = new Set(items.map((i) => i.stockItemId));
  const requested = new Map<string, ReviewedAllocation>();
  for (const a of allocations) {
    if (!itemIds.has(a.stockItemId) || !Number.isSafeInteger(a.locationId) || a.locationId <= 0)
      sourceRefuse("Invalid stock allocation.");
    const key = a.stockItemId + ":" + a.locationId;
    if (requested.has(key)) sourceRefuse("Duplicate stock allocation.");
    exactAmount(a.quantity, 3);
    requested.set(key, a);
  }
  return requested;
}

/** Locks the items' live balances and refuses factory-mirrored stock. */
async function loadRevaluationContextTx(
  tx: DbTransaction,
  companyId: number,
  items: readonly RevaluedItem[]
): Promise<RevaluationContext> {
  const balances = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, companyId),
        sql`${inventory.stockItemId} IN (${sql.join(
          items.map((i) => sql`${i.stockItemId}`),
          sql`, `
        )})`
      )
    )
    .orderBy(inventory.stockItemId, inventory.locationId)
    .for("update");
  const owned = new Set(
    (
      await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.companyId, companyId), isNull(locations.deletedAt)))
    ).map((l) => l.id)
  );
  const mirrored =
    await tx.execute(sql`SELECT 1 FROM stock_items si JOIN factory_bale_products f ON f.company_id=si.company_id AND si.code IN(f.code,f.article_code)
 WHERE si.company_id=${companyId} AND UPPER(si.uom)='BALE' AND si.id IN (${sql.join(
   items.map((i) => sql`${i.stockItemId}`),
   sql`, `
 )}) LIMIT 1`);
  if (mirrored.rows.length) sourceRefuse("Factory mirror stock is not eligible for an ERP cost correction.");
  return { balances, owned };
}

/** Revalues one reviewed on-hand location; quantities never move. */
async function revalueAllocationTx(
  tx: DbTransaction,
  p: RevaluationInput,
  ctx: RevaluationContext,
  a: ReviewedAllocation,
  piece: { q: Money; value: Money }
) {
  const { companyId, date } = p;
  const { q, value } = piece;
  const row = ctx.balances.find((i) => i.stockItemId === a.stockItemId && i.locationId === a.locationId);
  if (!ctx.owned.has(a.locationId) || !row || toMoney(row.quantity).lt(q) || toMoney(row.totalValue).lt(0))
    sourceRefuse("Reviewed remaining stock no longer matches live inventory.");
  const next = toMoney(row.totalValue).plus(value);
  if (next.lt(0)) sourceRefuse("Correction would make inventory value negative.");
  if (value.isZero()) return;
  await setInventoryValuationTx(tx, {
    companyId,
    locationId: a.locationId,
    stockItemId: a.stockItemId,
    before: row,
    totalValue: next.toFixed(2),
    averageRate: next.div(row.quantity).toFixed(7),
  });
  row.totalValue = next.toFixed(2);
  await tx.execute(sql`INSERT INTO inventory_value_movements(company_id,source_number,source_type,source_id,movement_date,stock_item_id,location_id,quantity_delta,value_delta)
    VALUES(${companyId},${p.sourceNumber},${p.sourceType},${p.sourceId},${date}::date,${a.stockItemId},${a.locationId},0,${value.toFixed(2)})`);
}

async function revalueItemTx(
  tx: DbTransaction,
  p: RevaluationInput,
  ctx: RevaluationContext,
  item: RevaluedItem,
  requested: Map<string, ReviewedAllocation>
) {
  const alloc = [...requested.values()]
    .filter((a) => a.stockItemId === item.stockItemId)
    .sort((a, b) => a.locationId - b.locationId);
  const qtys = alloc.map((a) => exactAmount(a.quantity, 3)),
    totalQty = sumMoney(qtys);
  if (totalQty.gt(item.quantity)) sourceRefuse("Reviewed stock allocation exceeds the original received quantity.");
  const pieces = allocateCents([...qtys, item.quantity.minus(totalQty)], item.share);
  let stockDelta = toMoney(0);
  const evidence: ReviewedAllocationEvidence[] = [];
  for (let j = 0; j < alloc.length; j++) {
    const a = alloc[j],
      q = qtys[j],
      value = pieces[j];
    if (q.isZero()) continue;
    await revalueAllocationTx(tx, p, ctx, a, { q, value });
    stockDelta = stockDelta.plus(value);
    evidence.push({ ...a, valueDelta: value.toFixed(2) });
  }
  return { stockDelta, evidence };
}

/**
 * Splits each item's cost delta between the operator-reviewed quantities that
 * are still on hand (revalued in the stock ledger, dated in the open period)
 * and the remainder that already left stock (sold, transferred out or
 * consumed). Quantities never move; only value. The caller decides where the
 * remainder is expensed.
 */
export async function applyReviewedStockRevaluationTx(tx: DbTransaction, p: RevaluationInput) {
  const requested = indexReviewedAllocations(p.items, p.allocations);
  if (!p.items.length) return { stockDelta: toMoney(0), evidence: [] as ReviewedAllocationEvidence[] };
  const ctx = await loadRevaluationContextTx(tx, p.companyId, p.items);
  let stockDelta = toMoney(0);
  const evidence: ReviewedAllocationEvidence[] = [];
  for (const item of p.items) {
    const revalued = await revalueItemTx(tx, p, ctx, item, requested);
    stockDelta = stockDelta.plus(revalued.stockDelta);
    evidence.push(...revalued.evidence);
  }
  return { stockDelta, evidence };
}
