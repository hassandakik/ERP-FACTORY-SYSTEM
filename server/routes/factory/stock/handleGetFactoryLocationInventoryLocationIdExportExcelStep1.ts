// Extracted from ./registerFactoryLocationInventoryRoutesPart2.ts
import type { Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getExportPriceVisibility } from "../../../helpers/exportVisibility";
import { db } from "../../../db";
import {
  customerOrderBales,
  customerOrders,
  factoryBaleProducts,
  factoryBales,
  factoryCategories,
  factorySettings,
} from "@shared/schema";
import { and, eq, inArray, isNull, or } from "drizzle-orm";

export async function handleGetFactoryLocationInventoryLocationIdExportExcelStep1(req: Request, res: Response) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };

  const locationId = parseId(req.params.locationId);

  if (locationId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(locationId))
    return { done: true as const, value: res.status(400).json({ message: "Invalid location ID" }) };

  const [fCfg] = await db
    .select({ hideAvgCost: factorySettings.hideAvgCost, hideSellingPrice: factorySettings.hideSellingPrice })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId))
    .limit(1);
  const userVis = await getExportPriceVisibility(req);
  const includeCost = req.query.includeCost !== "0" && !fCfg?.hideAvgCost && !userVis.hideCost;
  const includeSellPrice = req.query.includeSellPrice !== "0" && !fCfg?.hideSellingPrice && !userVis.hideSelling;

  // Only IN_STOCK — exclude FINALIZED and RESERVED
  const allLocationBales = await db
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        eq(factoryBales.erpLocationId, locationId),
        eq(factoryBales.status, "IN_STOCK")
      )
    );

  // Exclude bales in active orders: LOADING, PENDING_VERIFICATION, or VERIFIED
  const allLocationBaleIds = allLocationBales.map((b) => b.id);
  const loadingBaleIdsExport = new Set<number>();
  if (allLocationBaleIds.length > 0) {
    const loadingRows = await db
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
          inArray(customerOrderBales.baleId, allLocationBaleIds),
          isNull(customerOrders.deletedAt)
        )
      );
    for (const r of loadingRows) loadingBaleIdsExport.add(r.baleId);
  }
  const bales = allLocationBales.filter((b) => !loadingBaleIdsExport.has(b.id));

  const productIds = [...new Set(bales.map((b) => b.productId).filter((id): id is number => id != null && id > 0))];
  const products =
    productIds.length > 0
      ? await db.select().from(factoryBaleProducts).where(inArray(factoryBaleProducts.id, productIds))
      : [];
  const categoryIds = [...new Set(products.map((p) => p.categoryId).filter((id): id is number => id != null))];
  const categories =
    categoryIds.length > 0
      ? await db
          .select()
          .from(factoryCategories)
          .where(and(eq(factoryCategories.companyId, companyId), inArray(factoryCategories.id, categoryIds)))
      : [];

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const productCategoryNameMap = new Map(products.map((p) => [p.id, categoryMap.get(p.categoryId!) || ""]));
  return { done: false as const, locationId, includeCost, includeSellPrice, bales, products, productCategoryNameMap };
}
