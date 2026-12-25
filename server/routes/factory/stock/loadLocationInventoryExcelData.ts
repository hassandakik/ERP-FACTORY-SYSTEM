// Extracted from ./registerLocationInventoryExcelExportRoute.ts
import type { Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getExportPriceVisibility } from "../../../helpers/exportVisibility";
import { db } from "../../../db";
import { hasCurrentBaleOrder } from "../../../services/factory/baleCurrentOrderState";
import { factoryBaleProducts, factoryBales, factoryCategories, factorySettings } from "@shared/schema";
import { and, eq, inArray, isNull, not } from "drizzle-orm";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export async function loadLocationInventoryExcelData(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const locationId = parseId(req.params.locationId);

  if (locationId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(locationId)) return { done: true as const, value: res.status(400).json(apiError("INVALID_LOCATION_ID")) };

  const [fCfg] = await db
    .select({ hideAvgCost: factorySettings.hideAvgCost, hideSellingPrice: factorySettings.hideSellingPrice })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId))
    .limit(1);
  const userVis = await getExportPriceVisibility(req);
  const includeCost = req.query.includeCost !== "0" && !fCfg?.hideAvgCost && !userVis.hideCost;
  const includeSellPrice = req.query.includeSellPrice !== "0" && !fCfg?.hideSellingPrice && !userVis.hideSelling;

  // Book exports match the owned inventory view. Legacy consumers retain available stock.
  const bales = await db
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        eq(factoryBales.erpLocationId, locationId),
        req.query.view === "book"
          ? inArray(factoryBales.status, ["IN_STOCK", "LOST"])
          : eq(factoryBales.status, "IN_STOCK"),
        isNull(factoryBales.deletedAt),
        not(hasCurrentBaleOrder(companyId))
      )
    );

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
  const productCategoryNameMap = new Map(
    products.map((p) => [p.id, (p.categoryId === null ? undefined : categoryMap.get(p.categoryId)) || ""])
  );
  return {
    done: false as const,
    companyId,
    locationId,
    includeCost,
    includeSellPrice,
    bales,
    products,
    productCategoryNameMap,
  };
}
