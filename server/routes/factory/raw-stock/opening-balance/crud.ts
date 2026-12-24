/**
 * rawStockBalanceRoutesLegacy: RawStockOpeningBalance endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db, type DbTransaction } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { validateRequest } from "../../../../lib/validateRequest";
import { deleteOpeningBalanceInput, updateOpeningBalanceInput } from "../rawStockWriteRouteSchemas";
import { syncContainerCommissionJournalTx } from "../../../../services/factory/containerCommissionJournal";
import { factoryContainers, factoryRawStock, factoryMixBatchSources } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { registerOpeningBalanceReadRoute } from "./registerOpeningBalanceReadRoute";
import { updateOpeningBalanceRawStock } from "./updateOpeningBalanceRawStock";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export function registerRawStockOpeningBalanceRoutes(app: Express) {
  registerOpeningBalanceReadRoute(app);
  registerOpeningBalanceUpdateRoute(app);
}

function registerOpeningBalanceUpdateRoute(app: Express) {
  // PATCH a single opening-balance raw stock record
  // (This route's catch block already returns 400 for any thrown error, including
  // UnresolvedExchangeRateError from the FX helpers used below.)
  app.patch(
    "/api/factory/raw-stock/opening-balance/:id",
    requireAuth,
    validateRequest(updateOpeningBalanceInput),
    async (req: Request, res: Response) => {
      return await updateOpeningBalanceRawStock(req, res);
    }
  );

  // DELETE a single opening-balance raw stock record (bale-safe)
  app.delete(
    "/api/factory/raw-stock/opening-balance/:id",
    requireAuth,
    validateRequest(deleteOpeningBalanceInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });

        const [rawStockRow] = await db
          .select({
            id: factoryRawStock.id,
            containerId: factoryRawStock.containerId,
            containerStatus: factoryContainers.status,
          })
          .from(factoryRawStock)
          .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
          .where(and(eq(factoryRawStock.id, id), eq(factoryRawStock.companyId, companyId)))
          .limit(1);

        if (!rawStockRow) return res.status(404).json({ message: "Raw stock record not found" });
        if (rawStockRow.containerStatus !== "OPENING_BALANCE") {
          return res.status(400).json({
            message: "This record is not an opening balance entry and cannot be deleted through this endpoint",
          });
        }

        await db.transaction((tx) => deleteOpeningStockTx(tx, companyId, id, rawStockRow.containerId));

        res.json({ message: "Opening balance deleted. Linked bales remain intact." });
      } catch (error: unknown) {
        logger.error("Error deleting opening balance:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}

export async function deleteOpeningStockTx(tx: DbTransaction, companyId: number, id: number, containerId: number) {
  // Safely detach: null out containerId on mix batch sources referencing this container
  await tx
    .update(factoryMixBatchSources)
    .set({ containerId: null })
    .where(eq(factoryMixBatchSources.containerId, containerId));

  // Delete the raw stock row
  await tx.delete(factoryRawStock).where(eq(factoryRawStock.id, id));

  // Soft-delete the container by changing its status
  await tx.update(factoryContainers).set({ status: "DELETED" }).where(eq(factoryContainers.id, containerId));
  // Wave 14: its commission journal goes with the row.
  await syncContainerCommissionJournalTx(tx, companyId, containerId);
}
