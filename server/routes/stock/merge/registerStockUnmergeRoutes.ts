// Extracted from ./merge-logs.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth, requireNonPOS } from "../../../auth";
import { logAudit } from "../../helpers/_helpers";
import { stockItems, stockItemCodeAliases, stockItemMergeLogs } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { restoreInventoryRowsTx } from "../../../services/inventory/inventory-balance-writes/inventoryBalanceWrites";
import { inventoryCutoverRefusal } from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import { restoreRepointedLinesTx } from "../../../services/stock/merge/repointDocumentLines";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// The handler parseInt-s logId and answers its own 400 for a non-number.
const unmergeInput = {
  params: z.strictObject({ logId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerStockUnmergeRoutes(app: Express) {
  // ── Unmerge: POST /api/stock-items/merge-logs/:logId/unmerge ─────────────
  // Reverses a previous merge using the saved snapshotBefore.
  // Restores: item active status, inventory quantities/values, and the main code alias.
  // NOTE: Location prices deleted during merge and transferred aliases cannot be recovered.
  app.post(
    "/api/stock-items/merge-logs/:logId/unmerge",
    requireAuth,
    requireNonPOS,
    validateRequest(unmergeInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const userId = String(req.user?.id ?? req.session.userId ?? "");

        const logId = parseInt(req.params.logId);
        if (isNaN(logId)) return res.status(400).json({ message: "Invalid log ID" });

        const [log] = await db
          .select()
          .from(stockItemMergeLogs)
          .where(and(eq(stockItemMergeLogs.id, logId), eq(stockItemMergeLogs.companyId, companyId)));
        if (!log) return res.status(404).json({ message: "Merge log not found" });

        const { keptItemId, mergedItemId, mergedItemName, mergedItemCode, snapshotBefore, snapshotAfter } = log;

        // Wave 15: an unmerge rewrites both items' inventory rows from the
        // snapshot with no journal, so it is refused after the cut-over.
        const refusal = await inventoryCutoverRefusal(db, companyId, "stock-item-unmerge");
        if (refusal) return res.status(refusal.status).json(refusal.body);

        // Verify the merged item still exists and is soft-deleted (i.e. still unmerge-able)
        const [mergedItem] = await db
          .select()
          .from(stockItems)
          .where(and(eq(stockItems.id, mergedItemId), eq(stockItems.companyId, companyId)));
        if (!mergedItem) return res.status(404).json({ message: "Merged item record not found" });
        if (!mergedItem.deletedAt)
          return res.status(400).json({ message: "This item does not appear to be merged — it is currently active" });

        await db.transaction(async (tx) => {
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
              username: req.session?.username || req.user?.username || "unknown",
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
        });

        return res.json({ success: true, message: `"${mergedItemName}" has been restored as a separate item.` });
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );
}
