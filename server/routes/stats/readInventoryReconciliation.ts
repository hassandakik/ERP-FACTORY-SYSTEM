import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import type { Request, Response } from "express";
import { normalizeInventoryReportDay } from "../../services/stats/inventoryReconciliationMath";
import { readInventoryReconciliation } from "../../services/stats/inventoryReconciliation";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function sendInventoryReconciliation(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  const companyId = req.session.currentCompanyId;
  if (!companyId) return sendNoCompanySelected(res);
  // It's a consistency check, not an override: never query a different tenant.
  if (req.query.expectedCompany !== String(companyId))
    return res.status(409).json({ message: "Selected company changed" });
  const today = await companyBusinessDate(companyId);
  const day = normalizeInventoryReportDay(req.query.day, today);
  if (!day) return res.status(400).json({ message: "Invalid inventory reconciliation date" });
  const previousDay = new Date(Date.parse(day + "T00:00:00Z") - 86_400_000).toISOString().slice(0, 10);
  const result = await readInventoryReconciliation(companyId, day, previousDay);
  return res.json(result);
}
