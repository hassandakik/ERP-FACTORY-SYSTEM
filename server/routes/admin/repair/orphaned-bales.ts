/**
 * adminRepairRoutes: AdminOrphanedBale endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import {} from "@shared/schema";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { releaseOrphanedFactoryBales } from "../../../services/factory/factory-stock-writes/factoryBaleWrites";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** This repair takes no input. */
const noInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerAdminOrphanedBaleRoutes(app: Express) {
  app.post(
    "/api/admin/fix-orphaned-bales",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(noInput),
    async (_req, res) => {
      try {
        const companyId = resolveActiveCompanyId(_req);
        if (!companyId) return sendNoCompanySelected(res);
        const fixed = await releaseOrphanedFactoryBales(db, companyId);
        res.json({ fixed, message: fixed > 0 ? `Restored ${fixed} bale(s) to IN_STOCK` : "No orphaned bales found" });
      } catch (error: unknown) {
        logger.error("[BaleOrphanFix] Error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
