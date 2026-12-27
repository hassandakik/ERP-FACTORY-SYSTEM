import { factoryOperationalLocationRefusal } from "../../../services/factory/operationalLocationPolicy";
// Extracted from ./registerStockEntryRoute.ts
import type { Request, Response } from "express";
import { isFactorySessionLocation } from "../../../services/helpers/companyOwnership";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export async function parseStockEntryRequest(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const { items, erpLocationId, mixBatchId, entryDate } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "items array is required" }) };
  }
  if (!erpLocationId) {
    return { done: true as const, value: res.status(400).json({ message: "Location is required" }) };
  }
  if (!(await isFactorySessionLocation(req.session, erpLocationId))) {
    return { done: true as const, value: res.status(400).json({ message: "Location not found" }) };
  }
  const refusal = await factoryOperationalLocationRefusal(req, erpLocationId);
  if (refusal) return { done: true as const, value: res.status(403).json({ message: refusal }) };
  return { done: false as const, companyId, items, erpLocationId, mixBatchId, entryDate };
}
