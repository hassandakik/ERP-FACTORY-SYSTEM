import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { factoryPendingBales } from "@shared/schema";
import { pendingBaleId, pendingBaleReference } from "@shared/pendingBaleReferences";
import { db } from "../../db";
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import { factoryOperationalLocationRefusal } from "../../services/factory/operationalLocationPolicy";

/** Only Explorer resolves FIN aliases; operational scans continue to require REF. */
export async function resolvePendingBaleReference(req: Request, res: Response): Promise<boolean> {
  const id = pendingBaleId(req.params.referenceNumber);
  const companyId = resolveActiveCompanyId(req);
  if (!id || !companyId) return false;
  const [row] = await db
    .select()
    .from(factoryPendingBales)
    .where(and(eq(factoryPendingBales.companyId, companyId), eq(factoryPendingBales.id, id)));
  if (!row) return false;
  if (await factoryOperationalLocationRefusal(req, row.erpLocationId)) {
    res.status(404).json({ message: "Reference number not found" });
    return true;
  }
  if (row.finalReference) {
    req.params.referenceNumber = row.finalReference;
    return false;
  }
  res.json({
    pendingBale: { referenceNumber: pendingBaleReference(row.id), details: row.details, createdAt: row.createdAt },
    labelPrint: null,
    product: null,
    baleInfo: null,
    locationInfo: null,
    pressingBatch: null,
    mixBatch: null,
    containers_used: [],
    loadedOnOrder: null,
    auditHistory: [],
  });
  return true;
}
