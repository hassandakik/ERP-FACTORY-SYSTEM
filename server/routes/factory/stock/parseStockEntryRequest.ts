import type { Request } from "express";
import { HttpError } from "../../../lib/httpError";
import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
import type { StockEntry } from "../../../services/factory/stock-entry/stockEntryTypes";
import { isFactorySessionLocation } from "../../../services/helpers/companyOwnership";

/** Why an entry was refused before anything was saved. */
export class StockEntryRefusal extends HttpError {}

/** Reads a stock entry from the request; throws a StockEntryRefusal when it cannot be accepted. */
export async function parseStockEntryRequest(req: Request, companyId: number): Promise<StockEntry> {
  const { items, erpLocationId, mixBatchId, entryDate } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0)
    throw new StockEntryRefusal(400, "items array is required");
  if (!erpLocationId) throw new StockEntryRefusal(400, "Location is required");
  if (!(await isFactorySessionLocation(req.session, erpLocationId)))
    throw new StockEntryRefusal(400, "Location not found");
  const refusal = await factoryOperationalLocationRefusal(req, erpLocationId);
  if (refusal) throw new StockEntryRefusal(403, refusal);
  return { companyId, items, erpLocationId, mixBatchId, entryDate };
}
