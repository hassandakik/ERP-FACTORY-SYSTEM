// Extracted from ./locationInventoryExportRoutes.ts
import type { Request, Response } from "express";
import { getExportPriceVisibility } from "../../../helpers/exportVisibility";
import { db } from "../../../db";
import { factoryBales, customerOrders, customerOrderBales, factorySettings } from "@shared/schema";
import { eq, and, or, inArray, isNull } from "drizzle-orm";

export async function handleGetFactoryLocationInventoryExportAllStep1(req: Request, res: Response) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };

  const [fCfgAll] = await db
    .select({ hideAvgCost: factorySettings.hideAvgCost, hideSellingPrice: factorySettings.hideSellingPrice })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId))
    .limit(1);
  const userVisAll = await getExportPriceVisibility(req);
  const includeCost = req.query.includeCost !== "0" && !fCfgAll?.hideAvgCost && !userVisAll.hideCost;

  // Only IN_STOCK — exclude FINALIZED and RESERVED
  const allBalesRaw = await db
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.status, "IN_STOCK")))
    .orderBy(factoryBales.erpLocationId, factoryBales.productName);

  // Exclude bales in active orders: LOADING, PENDING_VERIFICATION, or VERIFIED
  const allBaleIdsRaw = allBalesRaw.map((b) => b.id);
  const loadingBaleIdsAll = new Set<number>();
  if (allBaleIdsRaw.length > 0) {
    const loadingRowsAll = await db
      .select({ baleId: customerOrderBales.baleId })
      .from(customerOrderBales)
      .innerJoin(customerOrders, eq(customerOrderBales.orderId, customerOrders.id))
      .where(
        and(
          or(
            eq(customerOrders.status, "LOADING"),
            eq(customerOrders.status, "PENDING_VERIFICATION"),
            eq(customerOrders.status, "VERIFIED")
          ),
          inArray(customerOrderBales.baleId, allBaleIdsRaw),
          eq(customerOrders.companyId, companyId),
          isNull(customerOrders.deletedAt)
        )
      );
    for (const r of loadingRowsAll) loadingBaleIdsAll.add(r.baleId);
  }
  const bales = allBalesRaw.filter((b) => !loadingBaleIdsAll.has(b.id));
  return { done: false as const, companyId, includeCost, bales };
}
