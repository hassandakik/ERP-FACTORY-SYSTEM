// Extracted from ./posContainerTrackingRoutes.ts
import type { Response } from "express";
import { and, eq } from "drizzle-orm";
import { intercompanyTrades } from "@shared/schema";
import { db } from "../../db";
import { type RawContainerRow } from "../../lib/gitHelpers";
import { storage } from "../../storage";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";

/** Mirror the ERP container-detail/export PO scope: a linked trade is one physical shipment. */
export async function resolvePosContainerPoIds(container: RawContainerRow, companyId: number, res: Response) {
  const companyPOs = await storage.getPurchaseOrdersByContainerForCompany(container.id, companyId);
  if (container.companyId === companyId) return companyPOs.map((po) => po.id);

  const linked = (await hasIntercompanyTradesTable())
    ? await db
        .select({ destinationPoId: intercompanyTrades.destinationPoId })
        .from(intercompanyTrades)
        .where(
          and(
            eq(intercompanyTrades.physicalContainerId, container.id),
            eq(intercompanyTrades.sourceCompanyId, container.companyId),
            eq(intercompanyTrades.destinationCompanyId, companyId),
            eq(intercompanyTrades.state, "active")
          )
        )
        .limit(2)
    : [];
  if (linked.length > 1) {
    res.status(409).json({ message: "Container has ambiguous active linked purchase orders" });
    return null;
  }
  const poIds = companyPOs.filter((po) => po.id === linked[0]?.destinationPoId).map((po) => po.id);
  if (poIds.length !== 1) {
    res.status(404).json({ message: "Container not found" });
    return null;
  }
  return poIds;
}
