import type { NextFunction, Request, Response } from "express";
import { effectiveDecisionFor } from "@shared/effectivePermissions";
import { getActiveCompanyPermissionContext } from "./activeCompanyPermissionContext";
import { readEffectivePermissions } from "./effectivePermissionStore";

type Dependencies = {
  context: typeof getActiveCompanyPermissionContext;
  permissions: typeof readEffectivePermissions;
};

/** Enforce the exact erp.stock_transfers:view rule without widening legacy access. */
export function createStockTransferHistoryViewPolicy(deps: Dependencies = {
  context: getActiveCompanyPermissionContext,
  permissions: readEffectivePermissions,
}) {
  return async function requireStockTransferHistoryView(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = await deps.context(req);
      const matrix = await deps.permissions(actor.companyId, actor.userId);
      const decision = effectiveDecisionFor(matrix, "erp.stock_transfers", "view");
      if (!decision?.allowed) {
        res.status(403).json({ code: "STOCK_TRANSFER_VIEW_DENIED", message: "Stock Transfer access is required." });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireStockTransferHistoryView = createStockTransferHistoryViewPolicy();
