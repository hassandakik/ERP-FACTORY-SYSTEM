// Extracted from ./rawStockAdjRoutes.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";

import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { deleteAdjustmentInput } from "./rawStockWriteRouteSchemas";
import { factoryContainers, factoryRawMaterialAdjustments, factoryRawStock } from "@shared/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";

import { registerRawStockAdjustmentCreateRoute } from "./registerRawStockAdjustmentCreateRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { deleteRawStockAdjustment } from "../../../services/factory/raw-stock/deleteRawStockAdjustment";
import { removeRawStockAdjustment } from "../../../services/factory/raw-stock/removeRawStockAdjustment";

export function registerRawStockAdjustmentDeleteRoute(app: Express) {
  registerRawStockAdjustmentCreateRoute(app);

  // DELETE a specific adjustment
  app.delete(
    "/api/factory/raw-stock/adjustments/:id",
    requireAuth,
    validateRequest(deleteAdjustmentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });

        // Fetch the adjustment to know whether it has linked accounting
        const [adj] = await db
          .select()
          .from(factoryRawMaterialAdjustments)
          .where(
            and(
              eq(factoryRawMaterialAdjustments.id, id),
              eq(factoryRawMaterialAdjustments.companyId, companyId),
              isNull(factoryRawMaterialAdjustments.deletedAt)
            )
          )
          .limit(1);
        if (!adj) return res.status(404).json({ message: "Adjustment not found" });

        if (adj.type === "DEDUCT" && adj.supplierId) {
          // For DEDUCT: restore receivedKg on the supplier's raw stock rows (LIFO — newest first),
          // then hard-delete the record so it no longer appears in the list.
          const stockRows = await db
            .select({ id: factoryRawStock.id, receivedKg: factoryRawStock.receivedKg })
            .from(factoryRawStock)
            .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
            .where(
              and(
                eq(factoryRawStock.companyId, companyId),
                eq(factoryContainers.supplierId, adj.supplierId),
                sql`${factoryContainers.status} != 'DELETED'`
              )
            )
            .orderBy(desc(factoryRawStock.offloadedAt));

          // Wave 11: restoring a deduction reverses its write-off (WASTE) in the
          // daily factory stock journal.
          await deleteRawStockAdjustment({ companyId, id, adj, stockRows });
        } else {
          // For ADD / REMOVE: soft-delete + clean up linked daybook entries and vouchers
          await removeRawStockAdjustment({ id, companyId, retirementActor: sessionRetirementActor(req) });
        }

        res.json({ success: true });
      } catch (error: unknown) {
        logger.error("Error deleting raw stock adjustment:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
