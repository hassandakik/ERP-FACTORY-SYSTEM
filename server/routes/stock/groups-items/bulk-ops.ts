/**
 * stockGroupsItemsRoutes: StockItemBulk endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { requireAuth, requireNonPOS } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { bulkAssignCategoryInput, bulkDeleteStockItemsInput, bulkRenameInput } from "./stockItemBulkSchemas";
import {
  bulkAssignStockItemCategory,
  bulkDeleteStockItems,
  bulkRenameStockItems,
} from "../../../services/stockItems/stockItemBulkWrites";
import { registerStockItemBulkUpdateRoutes } from "./registerStockItemBulkUpdateRoutes";
import { answerStockItemRefusal, stockItemActor } from "../stockItemServiceAnswers";

export function registerStockItemBulkRoutes(app: Express) {
  // Bulk delete stock items
  app.post(
    "/api/stock-items/bulk-delete",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkDeleteStockItemsInput),
    async (req, res) => {
      try {
        res.json(
          await bulkDeleteStockItems({
            companyId: req.session.currentCompanyId,
            rawIds: req.body.ids,
            actor: stockItemActor(req),
          })
        );
      } catch (error: unknown) {
        if (answerStockItemRefusal(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Bulk assign category to stock items
  app.post(
    "/api/stock-items/bulk-assign-category",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkAssignCategoryInput),
    async (req, res) => {
      try {
        res.json(
          await bulkAssignStockItemCategory({
            companyId: req.session.currentCompanyId,
            rawIds: req.body.ids,
            rawCategoryId: req.body.categoryId,
            captureSource: req,
          })
        );
      } catch (error: unknown) {
        if (answerStockItemRefusal(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  registerStockItemBulkUpdateRoutes(app);

  // Bulk rename stock items
  app.post(
    "/api/stock-items/bulk-rename",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkRenameInput),
    async (req, res) => {
      try {
        res.json(
          await bulkRenameStockItems({ companyId: req.session.currentCompanyId, body: req.body, captureSource: req })
        );
      } catch (error: unknown) {
        if (answerStockItemRefusal(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
