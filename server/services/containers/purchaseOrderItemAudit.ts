import type { Request } from "express";
import { eq } from "drizzle-orm";

import { purchaseOrders, poLineItems } from "@shared/schema";
import { logAudit } from "../../routes/helpers/_helpers";
import { purchaseOrderItemsUpdateStep } from "../../routes/containers/purchaseOrderItemsUpdateStep";
import { getSessionUserId } from "../../lib/requestContext";

import type { DbTransaction } from "../../db";
type Update = Awaited<ReturnType<typeof purchaseOrderItemsUpdateStep>>;
type Line = typeof poLineItems.$inferSelect;
export async function auditItemUpdate(tx: DbTransaction, req: Request, { id, existingPO, existingLineItems }: Update) {
  const [updatedRow] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
  const newLineItems = await tx.select().from(poLineItems).where(eq(poLineItems.poId, id));
  const _poItemChanges: Record<string, { old?: unknown; new?: unknown }> = {};

  const { _addedItems, _removedItems, _changedItems } = itemChanges(existingLineItems, newLineItems);
  if (_addedItems.length) _poItemChanges.itemsAdded = { new: _addedItems.join(", ") };
  if (_removedItems.length) _poItemChanges.itemsRemoved = { old: _removedItems.join(", ") };
  if (_changedItems.length) _poItemChanges.itemsChanged = { new: _changedItems.join("; ") };
  if (existingPO.poNumber !== updatedRow?.poNumber)
    _poItemChanges.poNumber = { old: existingPO.poNumber, new: updatedRow?.poNumber };
  if (existingPO.itemsTotal !== updatedRow?.itemsTotal)
    _poItemChanges.itemsTotal = { old: existingPO.itemsTotal, new: updatedRow?.itemsTotal };
  await logAudit(
    {
      userId: getSessionUserId(req),
      username: req.session.username || "unknown",
      companyId: req.session.currentCompanyId,
      action: "update",
      tableName: "purchase_orders",
      recordId: id,
      recordIdentifier: existingPO.poNumber || `PO #${id}`,
      changes: _poItemChanges,
    },
    tx
  );
}
function itemChanges(existingLineItems: Update["existingLineItems"], newLineItems: Line[]) {
  const _oldItemMap = new Map(existingLineItems.map((it) => [it.stockItemId, it]));
  const _newItemMap = new Map(newLineItems.map((it) => [it.stockItemId, it]));
  const _addedItems: string[] = [];
  const _removedItems: string[] = [];
  const _changedItems: string[] = [];
  for (const newIt of newLineItems) {
    const oldIt = _oldItemMap.get(newIt.stockItemId);
    if (oldIt) {
      const diffs = compareLine(oldIt, newIt);
      if (diffs.length) _changedItems.push(`${newIt.stockItemId}: ${diffs.join(", ")}`);
    } else {
      _addedItems.push(String(newIt.stockItemId || "new"));
    }
  }
  for (const oldIt of existingLineItems) {
    if (!_newItemMap.has(oldIt.stockItemId)) _removedItems.push(String(oldIt.stockItemId));
  }
  return { _addedItems, _removedItems, _changedItems };
}
function compareLine(oldIt: Update["existingLineItems"][number], newIt: Line) {
  const diffs: string[] = [];
  if (String(oldIt.quantity ?? "") !== String(newIt.quantity ?? ""))
    diffs.push(`qty: ${oldIt.quantity}→${newIt.quantity}`);
  if (String(oldIt.rate ?? "") !== String(newIt.rate ?? "")) diffs.push(`price changed`);
  return diffs;
}
