import { sendCompanyStock } from "./companyStock";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";

import { requireAuth } from "../../auth";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getInventoryPage } from "../../services/inventory/inventoryQueryService";
import { getActiveInventoryCompanyId, parseInventoryListFilters } from "./inventoryRequestContext";
import { apiError } from "@shared/i18n/serverMessages";
import { requireNonPOS } from "../../authWriteGuards";
import { readOfflineInventoryPages } from "../../services/reports/readOfflineInventoryPages";
import { requirePermission } from "../../lib/permissionMiddleware";

export function registerInventoryListRoutes(app: Express) {
  app.get(
    "/api/offline-reports/inventory-pages",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_inventory"),
    async (req, res) => {
      try {
        const companyId = getActiveInventoryCompanyId(req);
        const filters = parseInventoryListFilters(req);
        if (req.query.page !== undefined || filters.profile)
          return res.status(400).json({ message: "Unsupported scope" });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(await readOfflineInventoryPages(companyId, filters));
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        if (message === "OFFLINE_INVENTORY_SCOPE_INVALID") return res.status(400).json({ message });
        if (message === "OFFLINE_INVENTORY_SCOPE_TOO_LARGE") return res.status(413).json({ message });
        logger.error("Offline inventory projection failed", { module: "inventory", error });
        return sendHttpError(res, error, { message: "Failed to prepare inventory" });
      }
    }
  );

  app.get("/api/inventory", requireAuth, async (req, res) => {
    try {
      // POS inventory access must stay location-scoped via
      // /api/locations/:locationId/inventory, where assigned-location and cost
      // permissions are both enforced. The company-wide list is not safe for POS.
      if (hasRolePermission(req.user?.role, "pos.terminal")) return res.status(403).json(apiError("ROLE_FORBIDDEN"));

      if (req.query.profile === "company-stock") return await sendCompanyStock(req, res);
      const companyId = getActiveInventoryCompanyId(req);
      const filters = parseInventoryListFilters(req);
      return res.json(await getInventoryPage(companyId, filters));
    } catch (error: unknown) {
      logger.error("Inventory fetch failed", {
        module: "inventory",
        action: "getInventory",
        companyId: req.session.currentCompanyId,
        error,
      });
      const status = error instanceof Error && "statusCode" in error ? Number(error.statusCode) || 500 : 500;
      return res.status(status).json({ message: getErrorMessage(error) });
    }
  });
}
