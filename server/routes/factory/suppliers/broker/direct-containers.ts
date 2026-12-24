/**
 * supplierBrokerRoutes: SupplierDirectContainer endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { factoryContainers } from "@shared/schema";
import { eq, and, desc, isNull } from "drizzle-orm";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

export function registerSupplierDirectContainerRoutes(app: Express) {
  // ── Direct containers for a broker ────────────────────────────────────────
  // Returns containers whose supplier_id = brokerId (excludes children's containers).
  // Used by the Broker Overview Panel to show unassigned / direct containers.
  app.get("/api/factory/suppliers/:id/direct-containers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const brokerId = parseId(req.params.id);
      if (brokerId === null) return res.status(400).json({ message: "Invalid id" });

      const containers = await db
        .select({
          id: factoryContainers.id,
          containerNumber: factoryContainers.containerNumber,
          status: factoryContainers.status,
          currencyCode: factoryContainers.currencyCode,
          totalKg: factoryContainers.totalKg,
          ratePerKg: factoryContainers.ratePerKg,
          finalPayableAmount: factoryContainers.finalPayableAmount,
          arrivalDate: factoryContainers.arrivalDate,
          origin: factoryContainers.origin,
        })
        .from(factoryContainers)
        .where(
          and(
            eq(factoryContainers.companyId, companyId),
            eq(factoryContainers.supplierId, brokerId),
            isNull(factoryContainers.deletedAt)
          )
        )
        .orderBy(desc(factoryContainers.arrivalDate), desc(factoryContainers.createdAt));

      return res.json(containers);
    } catch (err: unknown) {
      logger.error("Direct containers error:", { error: err });
      return sendHttpError(res, err);
    }
  });

  // ───────────────────────────────────────────────
  // 2. Factory Categories CRUD
  // ───────────────────────────────────────────────
}
