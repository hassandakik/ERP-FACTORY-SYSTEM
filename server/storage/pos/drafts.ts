import { eq, sql } from "drizzle-orm";
import { db } from "../../db";
import type { DbTransaction } from "../../db";
import * as schema from "@shared/schema";

export interface DraftPosSaleSummary {
  id: number;
  location_id: number;
  locationId: number;
  created_at: Date | string;
  createdAt: Date | string;
  updated_at: Date | string | null;
  updatedAt: Date | string | null;
  item_count: number;
  total_qty: string | number;
  total_amount: string | number;
  currencyCode?: string | null;
  exchangeRate?: string | null;
}

export interface DraftPosSaleDetail extends schema.DraftPosSale {
  items: Array<{
    id: number;
    stockItemId: number;
    stockItemName: string | null;
    stockItemCode: string | null;
    quantity: string;
    rate: string;
    amount: string;
  }>;
}

export async function getAllDraftPosSales(userId: string, locationId?: number): Promise<DraftPosSaleSummary[]> {
  const { pool } = await import("../../db");
  const locationFilter = locationId ? "AND d.location_id = $2" : "";
  const params = locationId ? [userId, locationId] : [userId];
  const { rows } = await pool.query(
    `SELECT d.id,
            d.location_id,
            d.location_id AS "locationId",
            d.created_at,
            d.created_at AS "createdAt",
            d.updated_at,
            d.updated_at AS "updatedAt",
            d.currency_code AS "currencyCode",
            d.exchange_rate AS "exchangeRate",
            COALESCE(s.item_count, 0)::int AS item_count,
            COALESCE(s.total_qty, 0) AS total_qty,
            COALESCE(s.total_amount, 0) AS total_amount
     FROM draft_pos_sales d
     LEFT JOIN (
       SELECT draft_id,
              COUNT(*) AS item_count,
              SUM(quantity::numeric) AS total_qty,
              SUM(amount::numeric) AS total_amount
       FROM draft_pos_sale_items
       GROUP BY draft_id
     ) s ON s.draft_id = d.id
     WHERE d.user_id = $1 ${locationFilter}
     ORDER BY COALESCE(d.updated_at, d.created_at) DESC`,
    params
  );
  return rows;
}

export async function getDraftPosSaleByIdTx(
  executor: DbTransaction,
  id: number,
  lock = false
): Promise<DraftPosSaleDetail | undefined> {
  const query = executor.select().from(schema.draftPosSales).where(eq(schema.draftPosSales.id, id));
  const [draft] = lock ? await query.for("update") : await query;
  if (!draft) return undefined;

  const items = await executor
    .select({
      id: schema.draftPosSaleItems.id,
      stockItemId: schema.draftPosSaleItems.stockItemId,
      stockItemName: schema.stockItems.name,
      stockItemCode: schema.stockItems.code,
      quantity: schema.draftPosSaleItems.quantity,
      rate: schema.draftPosSaleItems.rate,
      amount: schema.draftPosSaleItems.amount,
    })
    .from(schema.draftPosSaleItems)
    .leftJoin(schema.stockItems, eq(schema.draftPosSaleItems.stockItemId, schema.stockItems.id))
    .where(eq(schema.draftPosSaleItems.draftId, id));

  return { ...draft, items };
}

export async function getDraftPosSaleById(id: number): Promise<DraftPosSaleDetail | undefined> {
  return getDraftPosSaleByIdTx(db as unknown as DbTransaction, id);
}

export async function createDraftPosSaleTx(
  executor: DbTransaction,
  draft: schema.DraftPosSaleWrite,
  items: Array<{ stockItemId: number; quantity: string; rate: string; amount: string }>
): Promise<schema.DraftPosSale> {
  const [newDraft] = await executor.insert(schema.draftPosSales).values(draft).returning();

  if (items.length > 0) {
    await executor.insert(schema.draftPosSaleItems).values(
      items.map((item) => ({
        draftId: newDraft.id,
        stockItemId: item.stockItemId,
        quantity: item.quantity,
        rate: item.rate,
        amount: item.amount,
      }))
    );
  }

  return newDraft;
}

export async function createDraftPosSale(
  draft: schema.DraftPosSaleWrite,
  items: Array<{ stockItemId: number; quantity: string; rate: string; amount: string }>
): Promise<schema.DraftPosSale> {
  return db.transaction((tx) => createDraftPosSaleTx(tx, draft, items));
}

export async function updateDraftPosSaleTx(
  executor: DbTransaction,
  id: number,
  draft: Partial<schema.DraftPosSaleWrite>,
  items?: Array<{ stockItemId: number; quantity: string; rate: string; amount: string }>
): Promise<schema.DraftPosSale> {
  const [updatedDraft] = await executor
    .update(schema.draftPosSales)
    .set({ ...draft, updatedAt: sql`now()` })
    .where(eq(schema.draftPosSales.id, id))
    .returning();

  if (!updatedDraft) throw new Error("POS draft not found");
  if (items) {
    await executor.delete(schema.draftPosSaleItems).where(eq(schema.draftPosSaleItems.draftId, id));
    if (items.length > 0) {
      await executor.insert(schema.draftPosSaleItems).values(
        items.map((item) => ({
          draftId: id,
          stockItemId: item.stockItemId,
          quantity: item.quantity,
          rate: item.rate,
          amount: item.amount,
        }))
      );
    }
  }

  return updatedDraft;
}

export async function updateDraftPosSale(
  id: number,
  draft: Partial<schema.DraftPosSaleWrite>,
  items?: Array<{ stockItemId: number; quantity: string; rate: string; amount: string }>
): Promise<schema.DraftPosSale> {
  return db.transaction((tx) => updateDraftPosSaleTx(tx, id, draft, items));
}

export async function deleteDraftPosSaleTx(executor: DbTransaction, id: number): Promise<void> {
  await executor.delete(schema.draftPosSaleItems).where(eq(schema.draftPosSaleItems.draftId, id));
  const deleted = await executor.delete(schema.draftPosSales).where(eq(schema.draftPosSales.id, id)).returning({
    id: schema.draftPosSales.id,
  });
  if (deleted.length !== 1) throw new Error("POS draft not found");
}

export async function deleteDraftPosSale(id: number): Promise<void> {
  return db.transaction((tx) => deleteDraftPosSaleTx(tx, id));
}
