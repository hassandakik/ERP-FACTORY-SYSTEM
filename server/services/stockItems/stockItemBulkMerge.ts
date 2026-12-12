// Bulk merge of duplicate stock items from (old code, keep code) pairs. Moved from
// server/routes/stock/merge/readBulkMergeRequest.ts and bulk-merge-parts.ts, which passed a
// `{ done, value }` sentinel between the request reader and the handler.
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  inventory,
  poLineItems,
  stockItemCodeAliases,
  stockItemLocationPrices,
  stockItemMergeLogs,
  stockItems,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { addInventoryValues, inventoryMoney } from "../../lib/inventoryMath";
import { mergeInventoryItemRowsTx } from "../inventory/inventory-balance-writes/inventoryBalanceWrites";
import { repointMergedItemLinesTx } from "../../routes/stock/merge/repointDocumentLines";
import { StockItemServiceError } from "./stockItemServiceError";

export type BulkMergePairResult = {
  oldCode: string;
  keepCode: string;
  status: "success" | "skipped" | "error";
  reason?: string;
  keptItemName?: string;
  oldItemName?: string;
  keptItemId?: number;
  mergedItemId?: number;
};

type StockItemRow = typeof stockItems.$inferSelect;
type InventoryRow = typeof inventory.$inferSelect;

/** The live item with this code, or the live item that has it as an alias (case-insensitive). */
async function resolveItem(companyId: number, code: string): Promise<StockItemRow | null> {
  const trimmed = code.trim().toUpperCase();
  const [direct] = await db
    .select()
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, companyId),
        sql`UPPER(${stockItems.code}) = ${trimmed}`,
        isNull(stockItems.deletedAt)
      )
    )
    .limit(1);
  if (direct) return direct;
  const [aliasRow] = await db
    .select({ stockItemId: stockItemCodeAliases.stockItemId })
    .from(stockItemCodeAliases)
    .where(
      and(eq(stockItemCodeAliases.companyId, companyId), sql`UPPER(${stockItemCodeAliases.aliasCode}) = ${trimmed}`)
    )
    .limit(1);
  if (!aliasRow) return null;
  const [fromAlias] = await db
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.id, aliasRow.stockItemId), isNull(stockItems.deletedAt)))
    .limit(1);
  return fromAlias ?? null;
}

/** Why the pair cannot be merged, or null when it can. */
function pairRefusal(keptItem: StockItemRow, duplicateItem: StockItemRow): string | null {
  if (keptItem.id === duplicateItem.id) return "Old and keep codes resolve to the same item";
  if (duplicateItem.deletedAt) return "Old item is already merged or deleted";
  if (keptItem.uom !== duplicateItem.uom) return `UOM mismatch: "${keptItem.uom}" vs "${duplicateItem.uom}"`;
  return null;
}

function inventorySnapshot(rows: InventoryRow[], into: Record<string, unknown> = {}) {
  for (const r of rows) {
    into[`${r.stockItemId}_${r.locationId}`] = {
      stockItemId: r.stockItemId,
      locationId: r.locationId,
      quantity: r.quantity,
      averageRate: r.averageRate,
      totalValue: r.totalValue,
    };
  }
  return into;
}

/** The duplicate's aliases move to the kept item (unless it has them), and its code becomes one. */
async function moveAliasesTx(
  tx: DbTransaction,
  companyId: number,
  keptItem: StockItemRow,
  duplicateItem: StockItemRow
) {
  const dupAliases = await tx
    .select()
    .from(stockItemCodeAliases)
    .where(eq(stockItemCodeAliases.stockItemId, duplicateItem.id));
  const keptAliases = await tx
    .select()
    .from(stockItemCodeAliases)
    .where(eq(stockItemCodeAliases.stockItemId, keptItem.id));
  const keptAliasCodes = new Set([keptItem.code, ...keptAliases.map((a) => a.aliasCode)]);
  for (const alias of dupAliases) {
    if (keptAliasCodes.has(alias.aliasCode)) continue;
    await tx
      .update(stockItemCodeAliases)
      .set({ stockItemId: keptItem.id })
      .where(eq(stockItemCodeAliases.id, alias.id));
    keptAliasCodes.add(alias.aliasCode);
  }
  if (!keptAliasCodes.has(duplicateItem.code)) {
    await tx.insert(stockItemCodeAliases).values({
      companyId,
      stockItemId: keptItem.id,
      aliasCode: duplicateItem.code,
      description: `Merged from: ${duplicateItem.name}`,
    });
  }
}

/** The duplicate's location prices move where the kept item has none, and are dropped elsewhere. */
async function movePricesTx(tx: DbTransaction, keptId: number, duplicateId: number) {
  const dupPrices = await tx
    .select()
    .from(stockItemLocationPrices)
    .where(eq(stockItemLocationPrices.stockItemId, duplicateId));
  const keptPrices = await tx
    .select()
    .from(stockItemLocationPrices)
    .where(eq(stockItemLocationPrices.stockItemId, keptId));
  const keptPriceLocations = new Set(keptPrices.map((p) => p.locationId));
  for (const price of dupPrices) {
    if (!keptPriceLocations.has(price.locationId)) {
      await tx
        .update(stockItemLocationPrices)
        .set({ stockItemId: keptId })
        .where(eq(stockItemLocationPrices.id, price.id));
    } else {
      await tx.delete(stockItemLocationPrices).where(eq(stockItemLocationPrices.id, price.id));
    }
  }
}

/**
 * Merges the duplicate into the kept item in one transaction: inventory,
 * aliases, prices, PO lines and stock document lines move to the kept item,
 * the duplicate is soft-deleted, and the kept item's total value must match
 * the two items' value before (within 0.02). The merge log is non-fatal.
 */
async function mergePair(companyId: number, userId: string, keptItem: StockItemRow, duplicateItem: StockItemRow) {
  const keptId = keptItem.id;
  const duplicateId = duplicateItem.id;

  const keptInvBefore = await db
    .select()
    .from(inventory)
    .where(and(eq(inventory.stockItemId, keptId), eq(inventory.companyId, companyId)));
  const dupInvBefore = await db
    .select()
    .from(inventory)
    .where(and(eq(inventory.stockItemId, duplicateId), eq(inventory.companyId, companyId)));
  const totalValueBefore = addInventoryValues(...[...keptInvBefore, ...dupInvBefore].map((row) => row.totalValue));
  const snapshotBefore = inventorySnapshot([...keptInvBefore, ...dupInvBefore]);
  const snapshotAfter: Record<string, unknown> = {};

  await db.transaction(async (tx) => {
    await mergeInventoryItemRowsTx(tx, { companyId, keptId, duplicateId });
    await moveAliasesTx(tx, companyId, keptItem, duplicateItem);
    await movePricesTx(tx, keptId, duplicateId);
    await tx
      .update(poLineItems)
      .set({ stockItemId: keptId, itemName: keptItem.name })
      .where(eq(poLineItems.stockItemId, duplicateId));
    // Wave 15 (M9): the stock document lines follow the stock (repointDocumentLines.ts).
    snapshotAfter.repointedLines = await repointMergedItemLinesTx(tx, companyId, duplicateId, keptId);
    await tx
      .update(stockItems)
      .set({ active: false, deletedAt: new Date(), name: `[MERGED] ${duplicateItem.name}` })
      .where(eq(stockItems.id, duplicateId));

    const keptInvAfter = await tx
      .select()
      .from(inventory)
      .where(and(eq(inventory.stockItemId, keptId), eq(inventory.companyId, companyId)));
    const totalValueAfter = addInventoryValues(...keptInvAfter.map((row) => row.totalValue));
    if (totalValueAfter.minus(totalValueBefore).abs().greaterThan("0.02")) {
      throw new Error(
        `Value integrity check failed — before: ${inventoryMoney(totalValueBefore)}, after: ${inventoryMoney(totalValueAfter)}`
      );
    }
    inventorySnapshot(keptInvAfter, snapshotAfter);
  });

  try {
    await db.insert(stockItemMergeLogs).values({
      companyId,
      keptItemId: keptId,
      keptItemCode: keptItem.code.slice(0, 50),
      keptItemName: keptItem.name,
      mergedItemId: duplicateId,
      mergedItemCode: duplicateItem.code.slice(0, 50),
      mergedItemName: duplicateItem.name,
      snapshotBefore,
      snapshotAfter,
      mergedByUserId: String(userId),
      notes: `Bulk merge via Excel`,
    });
  } catch {
    /* non-fatal */
  }
}

/** One pair's outcome; a failure of this pair is reported, not thrown. */
async function mergeOnePair(
  companyId: number,
  userId: string,
  oldCode: string,
  keepCode: string
): Promise<BulkMergePairResult> {
  try {
    const [keptItem, duplicateItem] = await Promise.all([
      resolveItem(companyId, keepCode),
      resolveItem(companyId, oldCode),
    ]);
    if (!keptItem) return { oldCode, keepCode, status: "skipped", reason: `Keep code "${keepCode}" not found` };
    if (!duplicateItem) return { oldCode, keepCode, status: "skipped", reason: `Old code "${oldCode}" not found` };
    const names = { keptItemName: keptItem.name, oldItemName: duplicateItem.name };
    const refusal = pairRefusal(keptItem, duplicateItem);
    if (refusal) return { oldCode, keepCode, status: "skipped", reason: refusal, ...names };

    await mergePair(companyId, userId, keptItem, duplicateItem);
    return { oldCode, keepCode, status: "success", ...names, keptItemId: keptItem.id, mergedItemId: duplicateItem.id };
  } catch (pairErr: unknown) {
    return { oldCode, keepCode, status: "error", reason: getErrorMessage(pairErr) };
  }
}

/**
 * Merges each (old code → keep code) pair in order, up to 500 pairs. Each pair
 * is merged, skipped (with the reason) or reported as an error on its own.
 */
export async function bulkMergeStockItems(input: {
  companyId: number | undefined;
  userId: string;
  pairs: { oldCode?: string | null; keepCode?: string | null }[] | null | undefined;
}): Promise<{ results: BulkMergePairResult[] }> {
  const { companyId, userId } = input;
  if (!companyId) throw new StockItemServiceError(400, "No company selected");
  const pairs = input.pairs ?? [];
  if (!Array.isArray(pairs) || pairs.length === 0) {
    throw new StockItemServiceError(400, "pairs array is required and must not be empty");
  }
  if (pairs.length > 500) throw new StockItemServiceError(400, "Maximum 500 pairs per request");

  const results: BulkMergePairResult[] = [];
  for (const { oldCode, keepCode } of pairs) {
    if (!oldCode || !keepCode) {
      results.push({ oldCode: oldCode ?? "", keepCode: keepCode ?? "", status: "skipped", reason: "Missing code" });
      continue;
    }
    results.push(await mergeOnePair(companyId, userId, oldCode, keepCode));
  }
  return { results };
}
