/**
 * deletedItemsRoutes: DeletedItemsPermanentDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../../../lib/httpHandlers";
import { requireAuth, requireNonPOS } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { PermanentDeleteRefused } from "../../../services/admin/deleted-items/permanent-delete-helpers";
import { permanentDeleteStep } from "./permanentDeleteStep";
import { permanentlyDeleteItemByType } from "./permanentlyDeleteItemByType";
import { permanentDeleteInput } from "../../../services/admin/deleted-items/permanent-delete";

export function registerDeletedItemsPermanentDeleteRoutes(app: Express) {
  // Permanently delete an item
  app.delete(
    "/api/deleted-items/:type/:id/permanent",
    requireAuth,
    requireNonPOS,
    validateRequest(permanentDeleteInput),
    async (req, res) => {
      try {
        const pd1 = await permanentDeleteStep({ req, res });
        if (pd1.done) return pd1.value;
        const { type } = pd1;
        const deleteItemByTypeResult = await permanentlyDeleteItemByType({ pd1, req, res });
        if (deleteItemByTypeResult.done) return deleteItemByTypeResult.value;

        res.json({ message: `${type} permanently deleted` });
      } catch (error: unknown) {
        if (error instanceof PermanentDeleteRefused) return res.status(409).json({ message: error.message });
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ============ AI Chatbot API Endpoints ============

  // Check if chatbot is enabled for current user
}
