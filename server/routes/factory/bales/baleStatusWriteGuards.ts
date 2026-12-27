/**
 * The guards and the delete path of the generic bale status / delete routes
 * (balesCrudRoutes.ts): accounting audit phase 19 C (F3) value-neutral policy,
 * combined at the merge of main #2134 with its physical-deletion service,
 * Priority Scan lock and live-loading check.
 */
import type { Request, Response } from "express";
import { factoryBales } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { BaleStatusChangeRefusal } from "../../../services/factory/baleStatusPolicy";
import { PhysicalBaleDeletionError } from "../stock/physicalBaleDeletion";
import {
  deletePreStockBalesAsActorTx,
  BaleOnFinalizedOrderError,
  BaleOnLiveLoadingError,
} from "../../../services/factory/bales/baleStatusWriteGuards";

/**
 * Deletes bales through the one physical-deletion service (loading links,
 * Priority Scan reversals, daily scans, deletion record, daybook), but only
 * pre-stock bales (Phase 19 C, F3): a valued bale is removed or written off
 * through Stock Removal. The caller holds the Priority Scan lock. One audit
 * row per bale (the bale as it was) in the same transaction. A bale that is
 * not this company's, or already deleted, is 404 (nothing written).
 */
export async function deletePreStockBalesTx(
  tx: DbTransaction,
  req: Request,
  companyId: number,
  baleIds: number[],
  reason: string
): Promise<(typeof factoryBales.$inferSelect)[]> {
  const userId = req.session.userId == null ? null : String(req.session.userId);
  const actorName = String(req.session.username || req.session.userId || "unknown");
  return deletePreStockBalesAsActorTx(tx, companyId, baleIds, reason, { userId, actorName });
}

/** The status-route errors that answer a client status (anything else is 500). */
export function baleWriteErrorResponse(res: Response, error: unknown) {
  if (error instanceof BaleStatusChangeRefusal) return res.status(409).json(error.body);
  if (error instanceof BaleOnFinalizedOrderError || error instanceof BaleOnLiveLoadingError)
    return res.status(409).json({ message: error.message });
  if (error instanceof PhysicalBaleDeletionError) return res.status(error.status).json({ message: error.message });
  return sendHttpError(res, error);
}
