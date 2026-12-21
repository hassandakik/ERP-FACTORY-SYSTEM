import type { Request } from "express";
import type { StockItem } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import { capturePhase9StockItemDeleteTx } from "../../edge/stockOutbox";
import { stockItemDeleteEvidence } from "./stockItemLifecycleCapture";
import { enforceCustomPartyDeletion } from "../security/customPartyDeletion";
import { getSessionUserId } from "../../lib/requestContext";
import { writeAuditEvent } from "../audit";

export async function deleteStockItemWithEvidence(
  req: Request,
  companyId: number,
  existingItem: StockItem,
  lanCapture: boolean
) {
  // Phase 21 (B): the write and its audit commit together.
  await db.transaction(async (tx) => {
    await enforceCustomPartyDeletion(tx, {
      delegated: req.customVerifiedDelete,
      kind: "stockItem",
      companyId,
      id: existingItem.id,
      userId: getSessionUserId(req),
    });
    await storage.deleteStockItem(existingItem.id, tx);
    if (lanCapture) await capturePhase9StockItemDeleteTx(tx, stockItemDeleteEvidence(req, existingItem));
    await writeAuditEvent(
      {
        userId: getSessionUserId(req),
        username: req.session.username || "unknown",
        companyId,
        action: "delete",
        tableName: "stock_items",
        recordId: existingItem.id,
        recordIdentifier: existingItem.name,
        changes: {
          name: { old: existingItem.name },
          code: { old: existingItem.code },
          uom: { old: existingItem.uom },
          sellingPrice: { old: existingItem.sellingPrice || "0" },
        },
      },
      tx
    );
  });
}
