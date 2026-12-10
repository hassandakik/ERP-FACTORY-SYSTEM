// Extracted from ./bulk-merge.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { requireAuth, requireNonPOS } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { bulkMergeStockItems } from "../../../services/stockItems/stockItemBulkMerge";
import { bulkMergeInput } from "./bulk-merge-helpers";
import { answerStockItemRefusal } from "../stockItemServiceAnswers";

export function registerStockItemBulkMergeRoutes(app: Express) {
  app.post(
    "/api/stock-items/bulk-merge",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkMergeInput),
    async (req: Request, res: Response) => {
      try {
        const merged = await bulkMergeStockItems({
          companyId: req.session.currentCompanyId,
          // `users.id` is a varchar UUID and `session.userId` is a string.
          userId: req.user?.id ?? req.session.userId ?? "",
          pairs: req.body.pairs,
        });
        return res.json(merged);
      } catch (error: unknown) {
        if (answerStockItemRefusal(res, error)) return;
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
