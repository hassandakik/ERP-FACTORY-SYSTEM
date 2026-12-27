// Extracted from ./permanentDeleteCases.ts
import { db } from "../../../db";
import { writeAuditEvent } from "../../../services/audit";
import { stockItems, stockItemCodeAliases, stockItemLocationPrices } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { PermanentDeleteRefused } from "../../../services/admin/deleted-items/permanent-delete-helpers";
import type { permanentDeleteStep } from "./permanentDeleteStep";
import type { Request, Response } from "express";

import { deleteInventoryRowsOfItemTx } from "../../../services/inventory/inventory-balance-writes/inventoryRowWrites";
import { STOCK_ITEM_HAS_HISTORY_MESSAGE, stockItemHasHistory } from "../../../services/inventory/stockItemHistory";
import { purgeEmployee } from "../../../services/admin/deleted-items/purgeEmployee";
import { purgeCustomer } from "../../../services/admin/deleted-items/purgeCustomer";

export type PermanentDeleteStepResult = Awaited<ReturnType<typeof permanentDeleteStep>>;

export async function permanentDeleteCustomer({
  pd1,
  req,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
  req: Request;
}) {
  const { itemId, companyId } = pd1;
  // Permanent customer delete — must clear all FK references first.
  // Use db.transaction() + tx.execute(sql`...`) matching the established
  // pattern in this file (pool.connect parameterized queries fail here).
  await purgeCustomer({ itemId, companyId, sessionUserId: req.session.userId, sessionUsername: req.session.username });
}

export async function permanentDeleteEmployee({
  pd1,
  req,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
  req: Request;
}) {
  const { itemId, companyId } = pd1;
  // Wave 12: refused while any voucher line, advance or payroll item names
  // the employee; otherwise one transaction, audited.
  await purgeEmployee({ itemId, companyId, sessionUserId: req.session.userId, sessionUsername: req.session.username });
}

export async function permanentDeleteStockItem({
  pd1,
  req,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
  req: Request;
}) {
  const { companyId, itemId } = pd1;
  // Wave 15 (M9): an item with stock history (document lines, stock
  // movements, shortage layers, valuation records, stock on hand) is
  // refused; its lines used to be deleted with it, so the documents
  // that moved it could no longer be reversed exactly. An item with
  // no history is removed in one transaction, audited.
  await db.transaction(async (tx) => {
    if (await stockItemHasHistory(tx, companyId, itemId))
      throw new PermanentDeleteRefused(STOCK_ITEM_HAS_HISTORY_MESSAGE);
    const [item] = await tx
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.id, itemId), eq(stockItems.companyId, companyId)));
    await deleteInventoryRowsOfItemTx(tx, itemId);
    await tx.delete(stockItemCodeAliases).where(eq(stockItemCodeAliases.stockItemId, itemId));
    await tx.delete(stockItemLocationPrices).where(eq(stockItemLocationPrices.stockItemId, itemId));
    await tx.delete(stockItems).where(and(eq(stockItems.id, itemId), eq(stockItems.companyId, companyId)));
    await writeAuditEvent(
      {
        userId: req.session.userId ?? "unknown",
        username: req.session.username || "unknown",
        companyId: companyId,
        action: "delete",
        tableName: "stock_items",
        recordId: itemId,
        recordIdentifier: item?.code ?? null,
        changes: { permanentDelete: { new: true }, stockItem: { old: item ?? null } },
      },
      tx
    );
  });
}
