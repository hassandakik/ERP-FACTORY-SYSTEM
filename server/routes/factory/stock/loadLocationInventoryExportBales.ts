// Extracted from ./locationInventoryExportRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Request, Response } from "express";
import { getExportPriceVisibility } from "../../../helpers/exportVisibility";
import { db } from "../../../db";
import { hasCurrentBaleOrder } from "../../../services/factory/baleCurrentOrderState";
import { factoryBales, factorySettings } from "@shared/schema";
import { eq, and, inArray, isNull, not } from "drizzle-orm";

export async function loadLocationInventoryExportBales(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const [fCfgAll] = await db
    .select({ hideAvgCost: factorySettings.hideAvgCost, hideSellingPrice: factorySettings.hideSellingPrice })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId))
    .limit(1);
  const userVisAll = await getExportPriceVisibility(req);
  const includeCost = req.query.includeCost !== "0" && !fCfgAll?.hideAvgCost && !userVisAll.hideCost;

  // Book exports match the owned inventory view. Legacy consumers retain available stock.
  const bales = await db
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        req.query.view === "book"
          ? inArray(factoryBales.status, ["IN_STOCK", "LOST"])
          : eq(factoryBales.status, "IN_STOCK"),
        isNull(factoryBales.deletedAt),
        not(hasCurrentBaleOrder(companyId))
      )
    )
    .orderBy(factoryBales.erpLocationId, factoryBales.productName);

  return { done: false as const, companyId, includeCost, bales };
}
