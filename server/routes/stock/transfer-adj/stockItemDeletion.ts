import type { Request, Response } from "express";
import type { StockItem } from "@shared/schema";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { capturePhase9StockItemDeleteTx } from "../../../edge/stockOutbox";
import { stockItemDeleteEvidence } from "../../../services/inventory/stockItemLifecycleCapture";
import { enforceCustomPartyDeletion } from "../../../services/security/customPartyDeletion";
import { CustomDeleteWindowRefusal } from "../../../services/security/customBusinessActionGate";
import { getSessionUserId } from "../../../lib/requestContext";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logAudit } from "../../helpers/_helpers";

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
    await logAudit(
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
export function sendStockItemDeleteError(res: Response, error: unknown) {
  if (error instanceof CustomDeleteWindowRefusal) {
    res.status(403).json({ code: error.code, message: error.message });
    return;
  }
  res.status(500).json({ message: getErrorMessage(error) });
}
