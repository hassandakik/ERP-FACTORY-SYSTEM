/**
 * Named writes of factory_bales beside the status moves of factoryStockState.ts:
 * new bales, their cost, mix batch and place, and removal or restoration.
 * Corrections of what a bale is live in factoryBaleDetailWrites.ts.
 *
 * Every write names the company the bale belongs to, so an id from another
 * company changes nothing. A status only changes through
 * transitionFactoryBalesTx, takeFactoryBalesTx or one of the operations below
 * that says so. The caller owns the transaction
 * and any row lock, and decides what a missed row means.
 */
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { factoryBales } from "@shared/schema";
import type { DatabaseOrTransaction, DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

export type FactoryBale = typeof factoryBales.$inferSelect;
export type NewFactoryBale = typeof factoryBales.$inferInsert;

export interface FactoryBaleKey {
  companyId: number;
  baleId: number;
}

export interface FactoryBaleCost {
  costPerKg: string;
  totalCost: string;
}

function baleOfCompany({ companyId, baleId }: FactoryBaleKey): SQL | undefined {
  return and(eq(factoryBales.id, baleId), eq(factoryBales.companyId, companyId));
}

/** Adds one bale and returns it as stored. */
export async function addFactoryBaleTx(tx: DbTransaction, bale: NewFactoryBale): Promise<FactoryBale> {
  const [added] = await tx.insert(factoryBales).values(bale).returning();
  return added;
}

/** Adds bales in one statement and returns them as stored. */
export async function addFactoryBalesTx(tx: DbTransaction, bales: NewFactoryBale[]): Promise<FactoryBale[]> {
  return tx.insert(factoryBales).values(bales).returning();
}

/**
 * Writes back the record of a bale that is already deleted, at its original id.
 * Null when the id or the reference is taken.
 */
export async function rebuildDeletedFactoryBaleTx(
  tx: DbTransaction,
  bale: Omit<NewFactoryBale, "status" | "deletedAt"> & { deletedAt: Date }
): Promise<{ id: number; status: string } | null> {
  const [row] = await tx
    .insert(factoryBales)
    .values({ ...bale, status: "DELETED" })
    .onConflictDoNothing()
    .returning({ id: factoryBales.id, status: factoryBales.status });
  return row ?? null;
}

/**
 * Puts back a purged bale row from its archived snapshot, every column as it
 * was. A new mandatory column or a broken foreign key fails instead of being
 * filled in. Null when the id or the reference is taken.
 */
export async function reinsertPurgedFactoryBaleTx(
  tx: DbTransaction,
  snapshot: object
): Promise<{ id: number; status: string } | null> {
  const result = await tx.execute<{ id: number; status: string }>(sql`
    INSERT INTO factory_bales
    SELECT (jsonb_populate_record(NULL::factory_bales, ${JSON.stringify(snapshot)}::jsonb)).*
    ON CONFLICT DO NOTHING
    RETURNING id, status
  `);
  return result.rows[0] ?? null;
}

/** Sets a bale's cost; with `weightKg`, the corrected weight the total was worked out from. */
export async function setFactoryBaleCostTx(
  tx: DbTransaction,
  bale: FactoryBaleKey,
  cost: Partial<FactoryBaleCost> & { weightKg?: string }
): Promise<FactoryBale | undefined> {
  const [updated] = await tx
    .update(factoryBales)
    .set({ ...cost, updatedAt: new Date() })
    .where(baleOfCompany(bale))
    .returning();
  return updated;
}

/** Records the mix batch the bales were made from. */
export async function linkFactoryBalesToMixTx(
  tx: DbTransaction,
  input: { companyId: number; baleIds: readonly number[]; mixBatchId: number }
): Promise<void> {
  if (input.baleIds.length === 0) return;
  await tx
    .update(factoryBales)
    .set({ mixBatchId: input.mixBatchId, updatedAt: new Date() })
    .where(and(eq(factoryBales.companyId, input.companyId), inArray(factoryBales.id, [...input.baleIds])));
}

/** Clears the mix batch from its bales, before the batch is deleted for good. */
export async function unlinkFactoryBalesFromMixTx(
  tx: DbTransaction,
  input: { companyId: number; mixBatchId: number }
): Promise<void> {
  await tx.execute(sql`
    UPDATE factory_bales SET mix_batch_id = NULL
     WHERE mix_batch_id = ${input.mixBatchId} AND company_id = ${input.companyId}
  `);
}

/** A pressed bale enters stock at its location, with its mix batch and cost. */
export async function stockPressedFactoryBaleTx(
  tx: DbTransaction,
  bale: FactoryBaleKey,
  pressed: FactoryBaleCost & { erpLocationId: number | null; mixBatchId: number; finalizedAt: Date }
): Promise<FactoryBale> {
  const [updated] = await tx
    .update(factoryBales)
    .set({ ...pressed, status: "IN_STOCK", updatedAt: pressed.finalizedAt })
    .where(baleOfCompany(bale))
    .returning();
  return updated;
}

/** Moves stocked bales between locations; returns the ids that were still in stock at `fromLocationId`. */
export async function moveFactoryBalesTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    baleIds: readonly number[];
    fromLocationId: number;
    toLocationId: number;
    movedAt: Date;
  }
): Promise<number[]> {
  const moved = await tx
    .update(factoryBales)
    .set({ erpLocationId: input.toLocationId, updatedAt: input.movedAt })
    .where(
      and(
        eq(factoryBales.companyId, input.companyId),
        eq(factoryBales.erpLocationId, input.fromLocationId),
        eq(factoryBales.status, "IN_STOCK"),
        isNull(factoryBales.deletedAt),
        inArray(factoryBales.id, [...input.baleIds])
      )
    )
    .returning({ id: factoryBales.id });
  return moved.map((row) => row.id);
}

/** Sends a bale out on a waste dispatch, or brings it back to stock when `wasteDispatchId` is null. */
export async function setFactoryBaleWasteDispatchTx(
  tx: DbTransaction,
  bale: FactoryBaleKey,
  wasteDispatchId: number | null
): Promise<void> {
  // waste_dispatch_id is not in the Drizzle table yet, so this one is SQL.
  await tx.execute(sql`
    UPDATE factory_bales
       SET status = ${wasteDispatchId === null ? "IN_STOCK" : "DISPATCHED"},
           waste_dispatch_id = ${wasteDispatchId}, updated_at = ${new Date()}
     WHERE id = ${bale.baleId} AND company_id = ${bale.companyId}
  `);
}

/** Marks a bale deleted; undefined when it already was. */
export async function removeFactoryBaleTx(tx: DbTransaction, bale: FactoryBaleKey): Promise<FactoryBale | undefined> {
  const now = new Date();
  const [removed] = await tx
    .update(factoryBales)
    .set({ status: "DELETED", deletedAt: now, updatedAt: now })
    .where(and(baleOfCompany(bale), isNull(factoryBales.deletedAt)))
    .returning();
  return removed;
}

/** Brings a deleted bale back to stock. With `onlyIfDeleted`, null when its status is no longer DELETED. */
export async function restoreFactoryBaleTx(
  tx: DbTransaction,
  bale: FactoryBaleKey,
  options: { onlyIfDeleted?: boolean } = {}
): Promise<{ id: number; status: string } | null> {
  const [restored] = await tx
    .update(factoryBales)
    .set({ status: "IN_STOCK", deletedAt: null, updatedAt: new Date() })
    .where(and(baleOfCompany(bale), options.onlyIfDeleted ? eq(factoryBales.status, "DELETED") : undefined))
    .returning({ id: factoryBales.id, status: factoryBales.status });
  return restored ?? null;
}

/** Deletes the bale's row for good. */
export function purgeFactoryBaleTx(tx: DbTransaction, bale: FactoryBaleKey) {
  return tx.delete(factoryBales).where(baleOfCompany(bale));
}

/** Frees bales still reserved for an order although no live order holds them; returns how many. */
export async function releaseOrphanedFactoryBales(executor: DatabaseOrTransaction, companyId: number): Promise<number> {
  const released = await executor.execute(sql`
    UPDATE factory_bales AS fb
       SET status = 'IN_STOCK', updated_at = NOW()
     WHERE fb.company_id = ${companyId}
       AND fb.status = 'RESERVED_FOR_ORDER'
       AND fb.deleted_at IS NULL
       AND NOT EXISTS (
         SELECT 1
           FROM customer_order_bales cob
           JOIN customer_orders co ON co.id = cob.order_id
          WHERE cob.bale_id = fb.id
            AND co.company_id = fb.company_id
            AND co.deleted_at IS NULL
            AND co.status IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION',
                              'VERIFIED', 'FINALIZED', 'DISPATCHED', 'SOLD')
       )
    RETURNING id
  `);
  return resultRows(released).length;
}
