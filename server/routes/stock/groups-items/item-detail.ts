/**
 * stockGroupsItemsRoutes: StockItemDetail endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { projectStockItem } from "../../../services/security/customFinancialProjection";
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { storage } from "../../../storage";
import { requireAuth } from "../../../auth";
import {} from "drizzle-orm";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerStockItemDetailRoutes(app: Express) {
  app.get("/api/stock-items/:id", requireAuth, async (req, res, next) => {
    // The merge history shares this shape of address and is registered after it.
    if (req.params.id === "merge-logs") return next();
    try {
      const stockItemId = parseInt(req.params.id);
      if (isNaN(stockItemId)) {
        return res.status(400).json({ message: "Invalid stock item ID" });
      }

      if (!req.session.currentCompanyId) {
        return sendNoCompanySelected(res);
      }

      const stockItem = await storage.getStockItemById(stockItemId);
      if (!stockItem) {
        return res.status(404).json({ message: "Stock item not found" });
      }

      if (stockItem.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({
          message: "Access denied: Stock item belongs to a different company",
        });
      }

      res.json(projectStockItem(req, stockItem));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
