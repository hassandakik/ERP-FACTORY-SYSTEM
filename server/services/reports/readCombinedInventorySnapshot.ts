import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { containers, inventory, locations, poLineItems, purchaseOrders, stockGroups, stockItems } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import { linkedReceiptEffectiveSql } from "../intercompany/linkedReceiptEffectiveSql";

export const COMBINED_INVENTORY_BASIS = "combined-inventory-atomic-v1";
const MAX_ROWS = 5_000;

type QuantityRow = {
  stockItemId: number | null;
  stockItemCode: string;
  stockItemName: string;
  stockGroupId: number | null;
  stockGroupName: string;
  quantity: string;
};
export type CombinedInventorySnapshotRow = {
  stockItemId: number | null;
  stockItemCode: string;
  stockItemName: string;
  stockGroupId: number | null;
  stockGroupName: string;
  inHandQty: number;
  otwQty: number;
  totalQty: number;
};

const key = (row: Pick<QuantityRow, "stockItemId" | "stockItemName">) =>
  row.stockItemId ? `id:${row.stockItemId}` : `name:${row.stockItemName.trim().toLocaleLowerCase("en")}`;
const finite = (value: string) => {
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error("COMBINED_INVENTORY_INVALID_QUANTITY");
  return result;
};

export function combineInventoryQuantityRows(
  inHand: readonly QuantityRow[],
  otw: readonly QuantityRow[]
): CombinedInventorySnapshotRow[] {
  const rows = new Map<string, CombinedInventorySnapshotRow>();
  const add = (source: readonly QuantityRow[], side: "inHandQty" | "otwQty") =>
    source.forEach((row) => {
      const rowKey = key(row);
      const quantity = finite(row.quantity);
      const current = rows.get(rowKey) ?? {
        stockItemId: row.stockItemId,
        stockItemCode: row.stockItemCode,
        stockItemName: row.stockItemName,
        stockGroupId: row.stockGroupId,
        stockGroupName: row.stockGroupName,
        inHandQty: 0,
        otwQty: 0,
        totalQty: 0,
      };
      current[side] += quantity;
      current.totalQty += quantity;
      if (!current.stockItemId && row.stockItemId) current.stockItemId = row.stockItemId;
      if (!current.stockItemCode && row.stockItemCode) current.stockItemCode = row.stockItemCode;
      if (!current.stockGroupId && row.stockGroupId) {
        current.stockGroupId = row.stockGroupId;
        current.stockGroupName = row.stockGroupName;
      }
      rows.set(rowKey, current);
    });
  add(inHand, "inHandQty");
  add(otw, "otwQty");
  if (rows.size > MAX_ROWS) throw new Error("COMBINED_INVENTORY_TOO_LARGE");
  return [...rows.values()].sort((a, b) =>
    a.stockItemName.localeCompare(b.stockItemName, undefined, { numeric: true, sensitivity: "base" })
  );
}

async function readRows(tx: DbTransaction, companyId: number, locationIds: number[], hasTrades: boolean) {
  const inHand = await tx
    .select({
      stockItemId: inventory.stockItemId,
      stockItemCode: sql<string>`COALESCE(${stockItems.code}, '')`,
      stockItemName: sql<string>`COALESCE(${stockItems.name}, '')`,
      stockGroupId: stockItems.stockGroupId,
      stockGroupName: sql<string>`COALESCE(${stockGroups.name}, '')`,
      quantity: sql<string>`COALESCE(SUM(${inventory.quantity}::numeric), 0)::text`,
    })
    .from(inventory)
    .innerJoin(locations, eq(inventory.locationId, locations.id))
    .leftJoin(stockItems, and(eq(inventory.stockItemId, stockItems.id), eq(stockItems.companyId, companyId)))
    .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
    .where(
      and(
        eq(inventory.companyId, companyId),
        inArray(inventory.locationId, locationIds),
        isNull(locations.deletedAt),
        isNull(stockItems.deletedAt)
      )
    )
    .groupBy(inventory.stockItemId, stockItems.code, stockItems.name, stockItems.stockGroupId, stockGroups.name)
    .orderBy(asc(stockItems.code));
  const visibility = hasTrades
    ? or(
        eq(containers.companyId, companyId),
        sql`EXISTS (SELECT 1 FROM intercompany_trades t WHERE t.physical_container_id=${containers.id} AND t.destination_company_id=${companyId} AND t.destination_po_id=${purchaseOrders.id} AND t.state='active')`
      )
    : eq(containers.companyId, companyId);
  const receiptSchema = hasTrades
    ? await tx.execute<{ present: boolean }>(
        sql`SELECT to_regclass('public.intercompany_destination_receipts') IS NOT NULL AS present`
      )
    : null;
  const unreceived =
    receiptSchema?.rows[0]?.present === true
      ? sql`NOT EXISTS (
        SELECT 1 FROM intercompany_trades t
        JOIN intercompany_destination_receipts r ON r.trade_id=t.id AND r.destination_company_id=t.destination_company_id
        CROSS JOIN LATERAL (${sql.raw(linkedReceiptEffectiveSql)}) effective
        WHERE effective.state='active' AND t.physical_container_id=${containers.id}
          AND (t.source_company_id=${companyId} OR t.destination_company_id=${companyId}) AND t.state='active'
          AND NOT EXISTS (SELECT 1 FROM intercompany_audit_events rev WHERE rev.event_type='intercompany-linked-receipt-reversed' AND rev.event_key='ic-linked-receipt-reversed:'||r.id)
      )`
      : undefined;
  const otw = await tx
    .select({
      stockItemId: poLineItems.stockItemId,
      stockItemCode: sql<string>`COALESCE(${stockItems.code}, '')`,
      stockItemName: sql<string>`COALESCE(${stockItems.name}, ${poLineItems.itemName}, '')`,
      stockGroupId: stockItems.stockGroupId,
      stockGroupName: sql<string>`COALESCE(${stockGroups.name}, '')`,
      quantity: sql<string>`COALESCE(SUM(${poLineItems.quantity}::numeric), 0)::text`,
    })
    .from(containers)
    .innerJoin(purchaseOrders, eq(purchaseOrders.containerId, containers.id))
    .innerJoin(poLineItems, eq(poLineItems.poId, purchaseOrders.id))
    .leftJoin(
      stockItems,
      and(eq(stockItems.id, poLineItems.stockItemId), eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt))
    )
    .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
    .where(and(visibility, eq(purchaseOrders.companyId, companyId), eq(containers.status, "OTW"), unreceived))
    .groupBy(
      poLineItems.stockItemId,
      stockItems.code,
      stockItems.name,
      poLineItems.itemName,
      stockItems.stockGroupId,
      stockGroups.name
    );
  return { inHand, otw };
}

export async function readCombinedInventorySnapshot(params: {
  companyId: number;
  actorId: string;
  locationIds: number[];
}) {
  const locations = [...new Set(params.locationIds)].sort((a, b) => a - b);
  if (!params.actorId || !Number.isSafeInteger(params.companyId) || !locations.length)
    throw new Error("COMBINED_INVENTORY_SCOPE_REQUIRED");
  const hasTrades = await hasIntercompanyTradesTable();
  return db.transaction(
    async (tx) => {
      const result = await readRows(tx, params.companyId, locations, hasTrades);
      return {
        basisVersion: COMBINED_INVENTORY_BASIS,
        companyId: params.companyId,
        actorId: params.actorId,
        locationIds: locations,
        capturedAt: new Date().toISOString(),
        complete: true as const,
        rows: combineInventoryQuantityRows(result.inHand, result.otw),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
