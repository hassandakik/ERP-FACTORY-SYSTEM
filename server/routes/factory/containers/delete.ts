/**
 * factoryContainersRoutes: FactoryContainerDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { checkFactoryAdmin } from "../helpers/_helpers";
import { factoryContainers } from "@shared/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  bulkDeleteContainersInput,
  deleteContainerInput,
  deleteFactoryContainerTx,
} from "../../../services/factory/containers/deleteFactoryContainer";

export function registerFactoryContainerDeleteRoutes(app: Express) {
  // ── Bulk cascade-delete containers ───────────────────────────────────────────
  app.post(
    "/api/factory/containers/bulk-delete",
    requireAuth,
    validateRequest(bulkDeleteContainersInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { ids } = req.body as { ids: number[] };
        if (!Array.isArray(ids) || ids.length === 0)
          return res.status(400).json({ message: "No container IDs provided" });

        // Verify all containers belong to this company
        const owned = await db
          .select({ id: factoryContainers.id })
          .from(factoryContainers)
          .where(
            and(
              inArray(factoryContainers.id, ids),
              eq(factoryContainers.companyId, companyId),
              isNull(factoryContainers.deletedAt)
            )
          );
        const ownedIds = owned.map((c) => c.id);
        if (ownedIds.length === 0) return res.status(404).json({ message: "No containers found" });

        // Soft-delete: hide containers from main listings while preserving all child rows
        // (raw stock, vouchers, daybook, etc.) so they can be restored from Settings → Deleted Items.
        // Permanent deletion (with the original cascade) is performed from the admin trash UI.
        await db
          .update(factoryContainers)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(and(inArray(factoryContainers.id, ownedIds), eq(factoryContainers.companyId, companyId)));

        // Soft delete only. The cascade that used to follow this line — daybook
        // entries, vouchers, charges, raw stock and the container rows
        // themselves — sat after an unconditional `return` and had been
        // unreachable for as long as that return was there. Removed rather than
        // left in place: the single-container DELETE below *does* cascade its
        // vouchers, so a long dead cascade sitting in the bulk handler read as
        // though this one did too. Permanent deletion is performed from the
        // admin trash UI.
        res.json({ deleted: ownedIds.length, ids: ownedIds });
      } catch (error: unknown) {
        logger.error("Error bulk-deleting factory containers:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  app.delete(
    "/api/factory/containers/:id",
    requireAuth,
    validateRequest(deleteContainerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const { id } = validatedInput(req, deleteContainerInput).params;

        const updatedId = await db.transaction((tx) =>
          deleteFactoryContainerTx(tx, companyId, id, sessionRetirementActor(req))
        );

        if (!updatedId) return res.status(404).json({ message: "Container not found" });
        res.json({ id: updatedId, message: "Container deleted" });
      } catch (error: unknown) {
        logger.error("Error deleting factory container:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
