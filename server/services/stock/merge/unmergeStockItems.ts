import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { stockItems, stockItemCodeAliases, stockItemMergeLogs } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { restoreInventoryRowsTx } from "../../inventory/inventory-balance-writes/inventoryBalanceWrites";
import { restoreRepointedLinesTx } from "./repointDocumentLines";
import { logAudit } from "../../../routes/helpers/_helpers";

interface UnmergeStockItemsInput {
  mergedItemName: string;
  mergedItemId: number;
  snapshotBefore: Record<string, unknown>;
  companyId: number;
  keptItemId: number;
  snapshotAfter: Record<string, unknown>;
  mergedItemCode: string;
  userId: string;
  logId: number;
  sessionUsername: string | undefined;
  requestUsername: string | undefined;
}

async function closeMergeRecord(
  tx: DbTransaction,
  {
    keptItemId,
    mergedItemCode,
    companyId,
    userId,
    sessionUsername,
    requestUsername,
    mergedItemId,
    mergedItemName,
    logId,
  }: {
    keptItemId: number;
    mergedItemCode: string;
    companyId: number;
    userId: string;
    sessionUsername: string | undefined;
    requestUsername: string | undefined;
    mergedItemId: number;
    mergedItemName: string;
    logId: number;
  }
) {
  // Step 3 — Delete the code alias created during merge (mergedItemCode → keptItemId)
  await tx
    .delete(stockItemCodeAliases)
    .where(
      and(
        eq(stockItemCodeAliases.stockItemId, keptItemId),
        eq(stockItemCodeAliases.aliasCode, mergedItemCode),
        eq(stockItemCodeAliases.companyId, companyId)
      )
    );

  await logAudit(
    {
      userId,
      username: sessionUsername || requestUsername || "unknown",
      companyId,
      action: "update",
      tableName: "stock_items",
      recordId: mergedItemId,
      recordIdentifier: mergedItemName,
      changes: {
        unmerge: {
          old: null,
          new: { logId, keptItemId, mergedItemId, mergedItemName },
        },
      },
    },
    tx
  );
  // Step 4 — Delete the merge log so the same merge cannot be unmerged twice
  await tx.delete(stockItemMergeLogs).where(eq(stockItemMergeLogs.id, logId));
}

export function unmergeStockItems({
  mergedItemName,
  mergedItemId,
  snapshotBefore,
  companyId,
  keptItemId,
  snapshotAfter,
  mergedItemCode,
  userId,
  logId,
  sessionUsername,
  requestUsername,
}: UnmergeStockItemsInput) {
  return db.transaction(async (tx) => {
    // Step 1 — Restore the merged item (undo soft-delete)
    await tx
      .update(stockItems)
      .set({ active: true, deletedAt: null, name: mergedItemName })
      .where(eq(stockItems.id, mergedItemId));

    // Step 2 — Restore inventory from snapshotBefore
    // The snapshot has entries keyed as `${stockItemId}_${locationId}`
    type SnapEntry = {
      stockItemId: number;
      locationId: number;
      quantity: string;
      averageRate: string;
      totalValue: string;
    };
    const snapEntries: SnapEntry[] = Object.values(snapshotBefore as Record<string, unknown>).map((v) => {
      const row = v as SnapEntry;
      return {
        stockItemId: Number(row.stockItemId),
        locationId: Number(row.locationId),
        quantity: String(row.quantity),
        averageRate: String(row.averageRate),
        totalValue: String(row.totalValue),
      };
    });

    // Both items' rows at the snapshot's locations are put back exactly.
    await restoreInventoryRowsTx(tx, {
      companyId,
      stockItemIds: [keptItemId, mergedItemId],
      snapshot: snapEntries,
    });

    // Wave 15 (M9): the document lines the merge repointed go back to the merged item.
    await restoreRepointedLinesTx(
      tx,
      keptItemId,
      mergedItemId,
      (snapshotAfter as Record<string, unknown> | null)?.repointedLines
    );
    await closeMergeRecord(tx, {
      keptItemId,
      mergedItemCode,
      companyId,
      userId,
      sessionUsername,
      requestUsername,
      mergedItemId,
      mergedItemName,
      logId,
    });
  });
}
