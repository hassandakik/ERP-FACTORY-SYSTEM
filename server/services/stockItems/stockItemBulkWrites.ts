// Bulk delete, bulk category assignment and bulk rename of stock items. Moved from
// server/routes/stock/groups-items/bulk-ops.ts; the routes now only parse the request and answer.
import type { Request } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { inventory, stockItems } from "@shared/schema";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { writeAuditEvent } from "../audit";
import {
  finishStockItemEditCaptureTx,
  stockItemEditRecorder,
  updateStockItemFieldsTx,
} from "../inventory/stockItemEditCapture";
import { StockItemServiceError, type StockItemActor } from "./stockItemServiceError";

/** What the factory LAN edit capture reads from the request (actor, client date). */
export type StockItemEditCaptureSource = Pick<Request, "session" | "headers" | "query" | "body">;

function requireCompany(companyId: number | undefined): number {
  if (!companyId) throw new StockItemServiceError(400, "No company selected");
  return companyId;
}

/**
 * The positive integer ids in the request. Each id is parsed explicitly to
 * prevent "operator does not exist: integer = text".
 */
function requestedStockItemIds(rawIds: unknown): number[] {
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw new StockItemServiceError(400, "Invalid or empty ids array");
  }
  const ids = rawIds.map((id) => parseInt(id as string, 10)).filter((n: number) => !isNaN(n) && n > 0);
  if (ids.length === 0) throw new StockItemServiceError(400, "No valid numeric IDs provided");
  return ids;
}

/**
 * Soft-deletes the company's items among `rawIds`, with one audit row per item
 * in the same transaction (Phase 21 B). Refuses when any item has inventory
 * records, whatever their quantity. Ids of other companies are skipped.
 */
export async function bulkDeleteStockItems(input: {
  companyId: number | undefined;
  rawIds: unknown;
  actor: StockItemActor;
}) {
  const companyId = requireCompany(input.companyId);
  const ids = requestedStockItemIds(input.rawIds);

  const validItems = await storage.bulkGetStockItemsByIds(ids, companyId);
  const validIds = validItems.map((item) => item.id);
  if (validIds.length === 0) throw new StockItemServiceError(404, "No valid stock items found to delete");

  const inventoryCheck = await db
    .selectDistinct({ stockItemId: inventory.stockItemId })
    .from(inventory)
    .where(inArray(inventory.stockItemId, validIds));
  if (inventoryCheck.length > 0) {
    const blockedIds = new Set(inventoryCheck.map((r) => Number(r.stockItemId)));
    const blockedCodes = validItems.filter((item) => blockedIds.has(item.id)).map((item) => item.code);
    throw new StockItemServiceError(
      400,
      `Cannot delete ${blockedCodes.length} item(s) — they have existing inventory records: ${blockedCodes.join(", ")}. Please clear all inventory first.`
    );
  }

  await db.transaction(async (tx) => {
    await storage.bulkDeleteStockItems(validIds, tx);
    for (const deletedItem of validItems) {
      await writeAuditEvent(
        {
          userId: input.actor.userId,
          username: input.actor.username,
          companyId,
          action: "delete",
          tableName: "stock_items",
          recordId: deletedItem.id,
          recordIdentifier: deletedItem.name,
          changes: {
            name: { old: deletedItem.name },
            code: { old: deletedItem.code },
            uom: { old: deletedItem.uom },
          },
        },
        tx
      );
    }
  });

  const skippedCount = ids.length - validIds.length;
  const message =
    skippedCount > 0
      ? `Successfully deleted ${validIds.length} stock item(s). ${skippedCount} item(s) were skipped (not found or belong to another company).`
      : `Successfully deleted ${validIds.length} stock item(s)`;
  return { message, deleted: validIds.length, skipped: skippedCount };
}

/**
 * Sets (or with a null category, clears) the category of the company's items
 * among `rawIds`. On the factory LAN server each item's change is recorded
 * for the cloud (owner decision 2026-11-02).
 */
export async function bulkAssignStockItemCategory(input: {
  companyId: number | undefined;
  rawIds: unknown;
  rawCategoryId: unknown;
  captureSource: StockItemEditCaptureSource;
}) {
  const companyId = requireCompany(input.companyId);
  const ids = requestedStockItemIds(input.rawIds);
  const { rawCategoryId } = input;
  const categoryId =
    rawCategoryId === null || rawCategoryId === undefined ? null : parseInt(rawCategoryId as string, 10);

  const validItems = await storage.bulkGetStockItemsByIds(ids, companyId);
  const validIds = validItems.map((item) => item.id);
  if (validIds.length === 0) throw new StockItemServiceError(404, "No valid stock items found");

  const nextCategoryId = isNaN(categoryId as number) ? null : categoryId;
  const recorder = stockItemEditRecorder("POST /api/stock-items/bulk-assign-category");
  if (recorder.active) {
    await db.transaction(async (tx) => {
      for (const id of validIds) await updateStockItemFieldsTx(tx, recorder, id, { categoryId: nextCategoryId });
      await finishStockItemEditCaptureTx(tx, input.captureSource, recorder);
    });
  } else {
    await db
      .update(stockItems)
      .set({ categoryId: nextCategoryId })
      .where(and(inArray(stockItems.id, validIds), eq(stockItems.companyId, companyId)));
  }
  return { message: `Category updated for ${validIds.length} item(s)`, updated: validIds.length };
}

interface BulkRenameRequest {
  findText?: unknown;
  replaceWith?: unknown;
  itemIds?: unknown;
  wholeWordOnly?: unknown;
  caseInsensitive?: unknown;
}

function renamePattern({ findText, replaceWith, itemIds, wholeWordOnly, caseInsensitive }: BulkRenameRequest) {
  if (!findText || typeof findText !== "string" || findText.trim() === "") {
    throw new StockItemServiceError(400, "findText is required");
  }
  if (typeof replaceWith !== "string") throw new StockItemServiceError(400, "replaceWith is required");
  if (!Array.isArray(itemIds) || itemIds.length === 0) {
    throw new StockItemServiceError(400, "itemIds must be a non-empty array");
  }
  const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = wholeWordOnly ? `\\b${escaped}\\b` : escaped;
  const flags = caseInsensitive !== false ? "gi" : "g";
  return { regex: new RegExp(pattern, flags), replaceWith, itemIds };
}

/**
 * Replaces `findText` in the names of the company's items among `itemIds`.
 * Each rename runs in its own savepoint, so one refused rename leaves the
 * others; renames that would empty a name are reported, not applied.
 */
export async function bulkRenameStockItems(input: {
  companyId: number | undefined;
  body: BulkRenameRequest;
  captureSource: StockItemEditCaptureSource;
}) {
  const companyId = requireCompany(input.companyId);
  const { regex, replaceWith, itemIds } = renamePattern(input.body);

  const results: { id: number; oldName: string; newName: string }[] = [];
  const failures: { id: number; name: string; reason: string }[] = [];
  const validItems = await storage.bulkGetStockItemsByIds(
    itemIds.map((id) => Number(id)),
    companyId
  );

  const recorder = stockItemEditRecorder("POST /api/stock-items/bulk-rename");
  await db.transaction(async (tx) => {
    for (const item of validItems) {
      const newName = item.name.replace(regex, replaceWith);
      if (newName === item.name) continue;
      if (!newName || newName.trim() === "") {
        failures.push({ id: item.id, name: item.name, reason: "Resulting name would be empty" });
        continue;
      }
      try {
        await tx.transaction(async (itemTx) => {
          await updateStockItemFieldsTx(itemTx, recorder, item.id, { name: newName });
        });
        results.push({ id: item.id, oldName: item.name, newName });
      } catch (err: unknown) {
        failures.push({ id: item.id, name: item.name, reason: getErrorMessage(err) });
      }
    }
    // Factory LAN server: the renames are recorded for the cloud.
    await finishStockItemEditCaptureTx(tx, input.captureSource, recorder);
  });

  return { message: `Renamed ${results.length} item(s)`, updated: results.length, results, failures };
}
