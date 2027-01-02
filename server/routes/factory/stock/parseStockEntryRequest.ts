// Extracted from ./registerStockEntryRoute.ts
import type { Request } from "express";
import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
import { StockEntryRefusal, type StockEntryRequest } from "../../../services/factory/stock-entry/stockEntryRequest";
import { isFactorySessionLocation } from "../../../services/helpers/companyOwnership";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** The checked stock entry of a request; throws `StockEntryRefusal` when it may not be entered. */
export async function parseStockEntryRequest(req: Request): Promise<StockEntryRequest> {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) throw new StockEntryRefusal(400, "No company selected");

  const { items, erpLocationId, mixBatchId, entryDate } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new StockEntryRefusal(400, "items array is required");
  }
  if (!erpLocationId) throw new StockEntryRefusal(400, "Location is required");
  if (!(await isFactorySessionLocation(req.session, erpLocationId))) {
    throw new StockEntryRefusal(400, "Location not found");
  }
  const refusal = await factoryOperationalLocationRefusal(req, erpLocationId);
  if (refusal) throw new StockEntryRefusal(403, refusal);
  return { companyId, items, erpLocationId, mixBatchId, entryDate };
}
