/**
 * The Factory stock state service: one place that changes a production bale's
 * status and a raw-stock row's consumed kilograms (audit item 3.6, the Factory
 * counterpart of the ERP inventory service).
 *
 *   - transitionFactoryBalesTx: named bales move from one status to another.
 *   - takeFactoryBalesTx: the first (or newest) N bales of a product at a
 *     location in one status move to another (a POS sale takes IN_STOCK bales,
 *     a void puts SOLD ones back).
 *   - changeFactoryRawStockUsedKgTx: a raw-stock row's used_kg moves by a
 *     signed number of kilograms (a mix batch consumes or gives back raw
 *     material).
 *
 * Rows are locked in id order, whatever order the business rule picks them in,
 * so two writers over the same bales or raw-stock rows cannot deadlock on each
 * other (backend-perf audit BP-21). Every change leaves its evidence in
 * factory_row_history (the row-history triggers on both tables record the old
 * and new values with the acting user). tests/direct-ledger-stock-writers.test.ts
 * keeps the list of writers that still bypass this service from growing.
 */
import { and, asc, desc, eq, inArray, isNull, notInArray, sql, type SQL } from "drizzle-orm";
import { customerOrderBales, factoryBales, factoryRawStock } from "@shared/schema";
import type { DbTransaction } from "../../db";

export interface FactoryBaleTransition {
  companyId: number;
  baleIds: readonly number[];
  toStatus: string;
  /** Only bales currently in one of these statuses move; omitted: any status. */
  fromStatuses?: readonly string[];
  /** Leave soft-deleted bales alone. */
  activeOnly?: boolean;
}

/**
 * Locks the named bales of the company that qualify, in id order, and moves
 * them to `toStatus`. Returns the ids that moved, ascending.
 */
export async function transitionFactoryBalesTx(tx: DbTransaction, input: FactoryBaleTransition): Promise<number[]> {
  const ids = [...new Set(input.baleIds)].sort((a, b) => a - b);
  if (ids.length === 0) return [];
  const conditions: SQL[] = [eq(factoryBales.companyId, input.companyId), inArray(factoryBales.id, ids)];
  if (input.fromStatuses) conditions.push(inArray(factoryBales.status, [...input.fromStatuses]));
  if (input.activeOnly) conditions.push(isNull(factoryBales.deletedAt));
  const locked = await tx
    .select({ id: factoryBales.id })
    .from(factoryBales)
    .where(and(...conditions))
    .orderBy(asc(factoryBales.id))
    .for("update");
  if (locked.length === 0) return [];
  const moved = await tx
    .update(factoryBales)
    .set({ status: input.toStatus, updatedAt: new Date() })
    .where(
      and(
        eq(factoryBales.companyId, input.companyId),
        inArray(
          factoryBales.id,
          locked.map((row) => row.id)
        )
      )
    )
    .returning({ id: factoryBales.id });
  return moved.map((row) => row.id).sort((a, b) => a - b);
}

export interface FactoryBaleTake {
  companyId: number;
  productId: number;
  locationId: number;
  fromStatus: string;
  toStatus: string;
  count: number;
  /** Take the highest ids first (a void re-opens the most recent sales). */
  newestFirst?: boolean;
  /**
   * All `count` or nothing: when fewer bales are available, none is moved and
   * `available` says how many there were (the caller refuses the sale).
   */
  requireAll?: boolean;
}

const TAKE_ATTEMPTS = 5;

/**
 * Picks up to `count` bales of the product at the location in `fromStatus`
 * (lowest ids first, or highest with `newestFirst`), locks them in id order and
 * moves them to `toStatus`. A bale another transaction moved in the meantime
 * is replaced by the next one. Returns the ids that moved, in pick order, and
 * how many bales were available.
 */
export async function takeFactoryBalesTx(
  tx: DbTransaction,
  input: FactoryBaleTake
): Promise<{ taken: number[]; available: number }> {
  const taken: number[] = [];
  for (let attempt = 0; attempt < TAKE_ATTEMPTS && taken.length < input.count; attempt += 1) {
    const candidates = await tx
      .select({ id: factoryBales.id })
      .from(factoryBales)
      .where(
        and(
          eq(factoryBales.companyId, input.companyId),
          eq(factoryBales.productId, input.productId),
          eq(factoryBales.erpLocationId, input.locationId),
          eq(factoryBales.status, input.fromStatus),
          taken.length > 0 ? notInArray(factoryBales.id, taken) : undefined
        )
      )
      .orderBy(input.newestFirst ? desc(factoryBales.id) : asc(factoryBales.id))
      .limit(input.count - taken.length);
    if (input.requireAll && taken.length + candidates.length < input.count) {
      return { taken, available: taken.length + candidates.length };
    }
    if (candidates.length === 0) break;
    const moved = new Set(
      await transitionFactoryBalesTx(tx, {
        companyId: input.companyId,
        baleIds: candidates.map((row) => row.id),
        fromStatuses: [input.fromStatus],
        toStatus: input.toStatus,
      })
    );
    taken.push(...candidates.map((row) => row.id).filter((id) => moved.has(id)));
    if (moved.size === candidates.length) break;
  }
  return { taken, available: taken.length };
}

/**
 * Moves a raw-stock row's used_kg by `deltaKg` (positive: consumed, negative:
 * given back) and returns the stored result. The row must belong to the
 * company; null when it does not exist.
 */
export async function changeFactoryRawStockUsedKgTx(
  tx: DbTransaction,
  input: { companyId: number; rawStockId: number; deltaKg: string }
): Promise<string | null> {
  const [row] = await tx
    .update(factoryRawStock)
    .set({ usedKg: sql`${factoryRawStock.usedKg} + ${input.deltaKg}::numeric` })
    .where(and(eq(factoryRawStock.id, input.rawStockId), eq(factoryRawStock.companyId, input.companyId)))
    .returning({ usedKg: factoryRawStock.usedKg });
  return row ? String(row.usedKg) : null;
}

/** Release physical allocations only when no other live order owns the bale. */
export async function releaseDeletedOrderBales(tx: DbTransaction, companyId: number, orderId: number) {
  // Soft-delete: release bales back to stock so they can be re-sold,
  // but preserve order/lines/charges/bale links so the order can be
  // restored from Settings → Deleted Items (note: bales currently in
  // stock will need to be re-reserved manually after restore).
  const bales = await tx
    .select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .where(eq(customerOrderBales.orderId, orderId));
  const baleIds = [
    ...new Set(bales.map((b) => b.baleId).filter((id): id is number => Number.isSafeInteger(id) && id > 0)),
  ];
  // A soft-deleted loading is no longer an active allocation. Release its
  // physical bales, but never make a bale available when a different
  // non-deleted order still owns it (e.g. an already verified invoice).
  if (baleIds.length > 0) {
    await tx
      .update(factoryBales)
      .set({ status: "IN_STOCK", updatedAt: new Date() })
      .where(
        and(
          eq(factoryBales.companyId, companyId),
          isNull(factoryBales.deletedAt),
          inArray(factoryBales.id, baleIds),
          sql`NOT EXISTS (
        SELECT 1 FROM customer_order_bales cob
        JOIN customer_orders co ON co.id = cob.order_id
        WHERE cob.bale_id = ${factoryBales.id}
          AND co.company_id = ${companyId}
          AND co.id <> ${orderId}
          AND co.deleted_at IS NULL
          AND co.status <> 'CANCELLED'
      )`
        )
      );
  }
}
