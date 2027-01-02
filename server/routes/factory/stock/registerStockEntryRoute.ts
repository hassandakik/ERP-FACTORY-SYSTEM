// Extracted from ./stockEntryRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { parseStockEntryRequest, StockEntryRefusal } from "./parseStockEntryRequest";
import { validateRequest } from "../../../lib/validateRequest";
import { stockEntryInput } from "./stockEntryRoutesSchemas";

import { finalizeStockEntry } from "../../../services/factory/stock-entry/finalizeStockEntryTx";
import { registerPendingBaleRoutes } from "./pendingBaleRoutes";

export function registerStockEntryRoute(app: Express) {
  registerPendingBaleRoutes(app);
  app.post(
    "/api/factory/stock-entry",
    requireAuth,
    validateRequest(stockEntryInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const stockEntry = await parseStockEntryRequest(req, companyId);
        const { entryDate } = stockEntry;

        // Parse optional backdated entry date; default to the company's business
        // date (wave 18 C: the server's, not the client's) so history is always
        // populated. This date is the production/history date only; finalizedAt
        // records the actual action time.
        let effectiveDateStr: string = await companyBusinessDate(companyId);
        if (entryDate && typeof entryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
          effectiveDateStr = entryDate;
        }

        const result = await finalizeStockEntry(stockEntry, req, effectiveDateStr);

        res.json({
          bales: result.bales,
          totalWeight: result.totalWeight.toNumber(),
          automaticPriorityModeEnabled: result.automaticPriorityModeEnabled,
          autoPriorityAllocations: result.autoPriorityAllocations,
          autoPrioritySummary: {
            allocated: result.autoPriorityAllocations.length,
            leftInStock: result.bales.length - result.autoPriorityAllocations.length,
          },
        });
      } catch (error: unknown) {
        if (error instanceof StockEntryRefusal) return res.status(error.statusCode).json({ message: error.message });
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error in stock entry:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
