/**
 * factoryBalesRoutes: BalesCrud endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";

import { baleWriteErrorResponse, deletePreStockBalesTx } from "./baleStatusWriteGuards";
import { lockPriorityScanQueueTx } from "../../../services/factory/bales/baleStatusWriteGuards";
import { registerBalesMaintenanceRoutes } from "./balesMaintenanceRoutes";
import { registerBaleBulkUpdateRoutes } from "./registerBaleBulkUpdateRoutes";
import { registerBaleStatusRoute } from "./registerBaleStatusRoute";
import { registerBaleRestoreToStockRoute } from "./registerBaleRestoreToStockRoute";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// The handler parses the id with parseId and keeps its own 400.
const deleteBaleInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerBalesCrudRoutes(app: Express) {
  registerBaleBulkUpdateRoutes(app);
  registerBaleStatusRoute(app);
  registerBaleRestoreAndDeleteRoutes(app);
}

function registerBaleRestoreAndDeleteRoutes(app: Express) {
  registerBaleRestoreToStockRoute(app);

  // Phase 19 C (F3): Admin/Owner; only a pre-stock bale (no value) is deleted
  // here; a valued or sold bale is removed or written off through Stock Removal
  // (409). The delete runs through the physical-deletion service (main #2134:
  // loading links, Priority Scan reversal, deletion record, daybook) and commits
  // with its audit row (the bale as it was).
  app.delete(
    "/api/factory/bales/:id",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(deleteBaleInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });

        await db.transaction(async (tx) => {
          await lockPriorityScanQueueTx(tx, companyId);
          await deletePreStockBalesTx(tx, req, companyId, [id], "Bale removed from Factory Bale History");
        });

        res.json({ message: "Bale deleted" });
      } catch (error: unknown) {
        baleWriteErrorResponse(res, error);
      }
    }
  );

  registerBalesMaintenanceRoutes(app);
}
