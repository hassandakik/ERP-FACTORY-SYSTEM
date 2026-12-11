// Extracted from ./spMigrationCutoverReadiness.ts
import { and, eq, or, sql } from "drizzle-orm";
import { inventory } from "@shared/schema";
import { db } from "../../../db";
import { pn } from "./spMigrationRehearsalCommon";
import { resultRows, firstRow } from "../../../lib/queryResult";
import type {
  CutoverReadinessStockDiff,
  CutoverReadinessUnmappedInventory,
  LocationMapRow,
} from "./spMigrationCutoverReadinessTypes";

export async function resolveTargetLocation(
  sourceId: number,
  targetId: number,
  sourceLocationId: number | null
): Promise<LocationMapRow | null> {
  if (!sourceLocationId) {
    const unassigned = await db.execute(sql`
      SELECT id FROM locations
      WHERE company_id = ${targetId} AND code = 'UNASSIGNED' AND deleted_at IS NULL
      LIMIT 1
    `);
    const row = firstRow(unassigned);
    return row
      ? {
          sourceLocationId: null,
          targetLocationId: pn(row.id),
          sourceCode: null,
          sourceName: "Unassigned",
          method: "unassigned",
        }
      : null;
  }

  const sourceResult = await db.execute(sql`
    SELECT id, code, name
    FROM locations
    WHERE id = ${sourceLocationId} AND company_id = ${sourceId} AND deleted_at IS NULL
    LIMIT 1
  `);
  const source = firstRow<{ code: string | null; name: string | null }>(sourceResult);
  if (!source) return null;

  if (source.code) {
    const byCode = await db.execute(sql`
      SELECT id FROM locations
      WHERE company_id = ${targetId} AND code = ${source.code} AND deleted_at IS NULL
      LIMIT 1
    `);
    if (firstRow(byCode)) {
      return {
        sourceLocationId,
        targetLocationId: pn(firstRow(byCode)?.id),
        sourceCode: source.code,
        sourceName: source.name,
        method: "code",
      };
    }
  }

  const byName = await db.execute(sql`
    SELECT id FROM locations
    WHERE company_id = ${targetId} AND lower(name) = lower(${source.name}) AND deleted_at IS NULL
    ORDER BY id ASC
    LIMIT 2
  `);
  const rows = resultRows(byName);
  if (rows.length === 1) {
    return {
      sourceLocationId,
      targetLocationId: pn(rows[0].id),
      sourceCode: source.code,
      sourceName: source.name,
      method: "name",
    };
  }
  return null;
}

export async function resolveTargetLedgerAccount(
  sourceAccountId: number | null,
  targetId: number
): Promise<number | null> {
  if (!sourceAccountId) return null;
  const sourceResult = await db.execute(sql`
    SELECT code, name, account_type, sub_type
    FROM ledger_accounts
    WHERE id = ${sourceAccountId} AND deleted_at IS NULL
    LIMIT 1
  `);
  const source = firstRow<{
    code: string | null;
    name: string | null;
    account_type: string | null;
    sub_type: string | null;
  }>(sourceResult);
  if (!source) return null;

  if (source.sub_type) {
    const bySubtype = await db.execute(sql`
      SELECT id FROM ledger_accounts
      WHERE company_id = ${targetId} AND sub_type = ${source.sub_type} AND deleted_at IS NULL
      LIMIT 1
    `);
    if (firstRow(bySubtype)) return pn(resultRows(bySubtype)[0].id);
  }
  if (source.code) {
    const byCode = await db.execute(sql`
      SELECT id FROM ledger_accounts
      WHERE company_id = ${targetId} AND lower(code) = lower(${source.code}) AND deleted_at IS NULL
      LIMIT 1
    `);
    if (firstRow(byCode)) return pn(resultRows(byCode)[0].id);
  }
  const byName = await db.execute(sql`
    SELECT id FROM ledger_accounts
    WHERE company_id = ${targetId}
      AND lower(name) = lower(${source.name})
      AND account_type = ${source.account_type}
      AND deleted_at IS NULL
    ORDER BY id ASC
    LIMIT 2
  `);
  const rows = resultRows(byName);
  return rows.length === 1 ? pn(rows[0].id) : null;
}

type InventoryPair = { stockItemId: number; locationId: number };
type MappedInventory = { source: Record<string, unknown>; pair: InventoryPair };
const TARGET_INVENTORY_BATCH = 250;
const inventoryPairKey = ({ stockItemId, locationId }: InventoryPair) => `${locationId}:${stockItemId}`;

async function readTargetInventoryBatch(companyId: number, pairs: InventoryPair[]) {
  return db
    .select({
      id: inventory.id,
      stockItemId: inventory.stockItemId,
      locationId: inventory.locationId,
      quantity: inventory.quantity,
      averageRate: inventory.averageRate,
    })
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, companyId),
        or(
          ...pairs.map((pair) =>
            and(eq(inventory.stockItemId, pair.stockItemId), eq(inventory.locationId, pair.locationId))
          )
        )
      )
    );
}

/** Fetch only mapped item/location pairs, in bounded batches, never one query per inventory row. */
async function loadTargetInventoryForPairs(companyId: number, pairs: InventoryPair[]) {
  const unique = [...new Map(pairs.map((pair) => [inventoryPairKey(pair), pair])).values()];
  const rows = new Map<string, Awaited<ReturnType<typeof readTargetInventoryBatch>>[number]>();
  for (let start = 0; start < unique.length; start += TARGET_INVENTORY_BATCH) {
    const batch = await readTargetInventoryBatch(companyId, unique.slice(start, start + TARGET_INVENTORY_BATCH));
    for (const row of batch) rows.set(inventoryPairKey(row), row);
  }
  return rows;
}

async function mapCutoverInventory(
  sourceId: number,
  targetId: number,
  sourceInventory: Record<string, unknown>[],
  stockItemMap: Map<number, number>
) {
  const locations = new Map<number | null, LocationMapRow | null>();
  const mapped: MappedInventory[] = [];
  const unmappedInventory: CutoverReadinessUnmappedInventory[] = [];
  for (const source of sourceInventory) {
    const sourceLocationId = source.location_id ? pn(source.location_id) : null;
    const sourceStockItemId = pn(source.stock_item_id);
    const stockItemId = stockItemMap.get(sourceStockItemId);
    if (stockItemId && !locations.has(sourceLocationId)) {
      locations.set(sourceLocationId, await resolveTargetLocation(sourceId, targetId, sourceLocationId));
    }
    const location = locations.get(sourceLocationId);
    if (!stockItemId || !location) {
      unmappedInventory.push({
        sourceInventoryId: pn(source.id),
        sourceStockItemId,
        sourceLocationId,
        missing: !stockItemId ? "stock_item" : "location",
      });
      continue;
    }
    mapped.push({ source, pair: { stockItemId, locationId: location.targetLocationId } });
  }
  return { mapped, unmappedInventory };
}

export async function compareCutoverInventory(
  sourceId: number,
  targetId: number,
  sourceInventory: Record<string, unknown>[],
  stockItemMap: Map<number, number>
) {
  const { mapped, unmappedInventory } = await mapCutoverInventory(sourceId, targetId, sourceInventory, stockItemMap);
  const targetRows = await loadTargetInventoryForPairs(
    targetId,
    mapped.map(({ pair }) => pair)
  );
  const stockDiffs: CutoverReadinessStockDiff[] = [];
  for (const { source, pair } of mapped) {
    const target = targetRows.get(inventoryPairKey(pair));
    const sourceQty = pn(source.quantity);
    const sourceRate = pn(source.average_rate);
    const targetQty = pn(target?.quantity);
    const targetRate = pn(target?.averageRate);
    if (Math.abs(sourceQty - targetQty) <= 0.0001 && Math.abs(sourceRate - targetRate) <= 0.0001) continue;
    stockDiffs.push({
      sourceInventoryId: pn(source.id),
      targetInventoryId: target ? pn(target.id) : null,
      sourceStockItemId: pn(source.stock_item_id),
      targetStockItemId: pair.stockItemId,
      sourceLocationId: source.location_id ? pn(source.location_id) : null,
      targetLocationId: pair.locationId,
      sourceQty,
      targetQty,
      sourceRate,
      targetRate,
    });
  }
  return { stockDiffs, unmappedInventory };
}
