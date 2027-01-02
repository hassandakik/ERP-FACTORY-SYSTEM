import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
import { validateRequest } from "../../../lib/validateRequest";
import { pendingStockEntryInput } from "./stockEntryRoutesSchemas";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { sendHttpError, getErrorMessage } from "../../../lib/httpHandlers";
import { parseStockEntryRequest, StockEntryRefusal } from "./parseStockEntryRequest";
import { invalidateFactoryKpis } from "../bales/_helpers";
import { finalizePendingBales } from "../../../services/factory/stock-entry/finalizePendingBales";
import { listPendingBales, pendingRow } from "../../../services/factory/stock-entry/pendingBaleStore";
import type { FinalizeStockEntry } from "../../../services/factory/stock-entry/stockEntryTypes";
import { savePendingStockEntry } from "../../../services/factory/stock-entry/savePendingStockEntry";

export function registerPendingBaleRoutes(app: Express, finalize: FinalizeStockEntry) {
  app.get("/api/factory/stock-entry/pending", requireAuth, async (req, res) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const rows = await listPendingBales(companyId);
      const allowed = await Promise.all(
        [...new Set(rows.map((row) => row.erpLocationId))].map(async (id) =>
          (await factoryOperationalLocationRefusal(req, id)) ? null : id
        )
      );
      res.json(rows.filter((row) => allowed.includes(row.erpLocationId)).map(pendingRow));
    } catch (error) {
      sendHttpError(res, error);
    }
  });
  app.post(
    "/api/factory/stock-entry/pending",
    requireAuth,
    validateRequest(pendingStockEntryInput),
    async (req, res) => {
      try {
        return await handlePendingStockEntry(req, res, finalize);
      } catch (error) {
        if (sendFactoryCostBasisRefusal(res, error)) return;
        const status = error instanceof StockEntryRefusal ? error.statusCode : 400;
        res.status(status).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function handlePendingStockEntry(req: Request, res: Response, finalize: FinalizeStockEntry) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return sendNoCompanySelected(res);
  const date = await companyBusinessDate(companyId);
  if (req.body.pendingIds) {
    if (req.body.pending) return res.status(400).json({ message: "Choose one pending bale action" });
    const result = await finalizePendingBales(req, companyId, date, req.body.pendingIds, finalize);
    invalidateFactoryKpis(companyId);
    return res.json(result);
  }
  if (!req.body.pending) return res.status(400).json({ message: "Choose a pending bale action" });
  const entry = await parseStockEntryRequest(req, companyId);
  if (!req.body.pendingRequestId) return res.status(400).json({ message: "Pending entry request ID is required" });
  const result = await savePendingStockEntry(req, entry, date, finalize);
  invalidateFactoryKpis(companyId);
  return res.json(result);
}
