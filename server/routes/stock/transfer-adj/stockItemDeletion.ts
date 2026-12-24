import type { Response } from "express";
import { CustomDeleteWindowRefusal } from "../../../services/security/customBusinessActionGate";
import { sendHttpError } from "../../../lib/httpHandlers";
export { deleteStockItemWithEvidence } from "../../../services/inventory/stockItemDeletion";

export function sendStockItemDeleteError(res: Response, error: unknown) {
  if (error instanceof CustomDeleteWindowRefusal) {
    res.status(403).json({ code: error.code, message: error.message });
    return;
  }
  sendHttpError(res, error);
}
