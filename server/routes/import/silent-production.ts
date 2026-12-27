/**
 * importRoutes: SilentProduction endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { z } from "zod";
import { sendHttpError } from "../../lib/httpHandlers";
import { allStockItemsOwned, ownLocationIds } from "../../services/helpers/companyOwnership";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { applySilentProduction } from "../../services/inventory/silentProductionService";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

/** The handler reads ids with parseInt and amounts with parseMoneyInput. */
const numberOrString = z.union([z.number(), z.string()]);
const silentProductionInput = {
  query: emptyQuery,
  body: z.strictObject({
    locationId: numberOrString.nullable().optional(),
    type: z.string().nullable().optional(),
    items: z
      .array(
        z.strictObject({
          stockItemId: numberOrString.nullable().optional(),
          quantity: numberOrString.nullable().optional(),
          rate: numberOrString.nullable().optional(),
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

export function registerSilentProductionRoutes(app: Express) {
  // POST /api/inventory/silent-production — Developer-only silent production/consumption adjustment
  app.post(
    "/api/inventory/silent-production",
    requireAuth,
    requireNonPOS,
    validateRequest(silentProductionInput),
    async (req, res) => {
      try {
        if (!hasRolePermission(req.user?.role, "system.developer")) {
          return res.status(403).json({ message: "Developer access required" });
        }
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const { locationId, type, items } = req.body;
        if (!locationId || !type || !Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "locationId, type, and items are required" });
        }
        if (type !== "Production" && type !== "Consumption") {
          return res.status(400).json({ message: "type must be Production or Consumption" });
        }

        const locId = parseInt(locationId);
        // Body ids are outside the path-based company scope: check them here.
        if (!(await ownLocationIds(companyId, [locId])).has(locId)) {
          return res.status(400).json({ message: "Location not found" });
        }
        if (
          !(await allStockItemsOwned(
            companyId,
            items.map((item: { stockItemId?: unknown }) => item?.stockItemId)
          ))
        ) {
          return res.status(400).json({ message: "Stock item not found" });
        }
        const { applied } = await applySilentProduction({
          companyId,
          locationId: locId,
          type,
          items,
          actor: req.user ? { userId: String(req.user.id), username: String(req.user.username) } : null,
        });

        res.json({ success: true, applied, type });
      } catch (err: unknown) {
        logger.error("Silent production/consumption error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}
