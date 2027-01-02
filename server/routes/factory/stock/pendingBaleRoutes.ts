import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
import { StockEntryRefusal } from "../../../services/factory/stock-entry/stockEntryRequest";
import { validateRequest } from "../../../lib/validateRequest";
import { pendingStockEntryInput } from "./stockEntryRoutesSchemas";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { sendHttpError, getErrorMessage } from "../../../lib/httpHandlers";
import { parseStockEntryRequest } from "./parseStockEntryRequest";
import { finalizePendingBales } from "../../../services/factory/stock-entry/finalizePendingBales";
import { listOpenPendingBales, pendingRow } from "../../../services/factory/stock-entry/pendingBaleStore";
import { savePendingStockEntry } from "../../../services/factory/stock-entry/savePendingStockEntry";
import { invalidateFactoryKpis } from "../bales/_helpers";

export function registerPendingBaleRoutes(app: Express) {
  app.get("/api/factory/stock-entry/pending", requireAuth, async (req, res) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const rows = await listOpenPendingBales(companyId);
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
        return await handlePendingStockEntry(req, res);
      } catch (error) {
        if (error instanceof StockEntryRefusal) return sendHttpError(res, error);
        if (sendFactoryCostBasisRefusal(res, error)) return;
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function handlePendingStockEntry(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return sendNoCompanySelected(res);
  const date = await companyBusinessDate(companyId);
  if (req.body.pendingIds) {
    if (req.body.pending) return res.status(400).json({ message: "Choose one pending bale action" });
    const result = await finalizePendingBales(req, companyId, date, req.body.pendingIds);
    invalidateFactoryKpis(companyId);
    return res.json(result);
  }
  if (!req.body.pending) return res.status(400).json({ message: "Choose a pending bale action" });
  const entry = await parseStockEntryRequest(req);
  if (!req.body.pendingRequestId) return res.status(400).json({ message: "Pending entry request ID is required" });
  const result = await savePendingStockEntry(req, entry, date);
  invalidateFactoryKpis(companyId);
  return res.json(result);
}
