// Extracted from ./retailCatalogRoutes.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { db } from "../db";
import { parseRetailReceiptFilters } from "../services/retail/retailReceiptFilters";
import { sendNoCompanySelected } from "../lib/noCompanySelected";
import { type CatalogQuery, positiveInteger, normalize } from "../services/retail-fashion/retailCatalogFilters";

export function parseCatalogQuery(req: Request): CatalogQuery {
  const page = positiveInteger(req.query.page) ?? 1;
  const pageSize = Math.min(positiveInteger(req.query.pageSize) ?? 60, 100);
  const stockStatusRaw = String(req.query.stockStatus ?? "all");
  const stockStatus = (["all", "in", "low", "out"] as const).includes(stockStatusRaw as CatalogQuery["stockStatus"])
    ? (stockStatusRaw as CatalogQuery["stockStatus"])
    : "all";

  return {
    ...parseRetailReceiptFilters(req.query),
    search: normalize(req.query.search),
    brandId: positiveInteger(req.query.brandId),
    noBrand: req.query.brandId === "none",
    color: normalize(req.query.color),
    size: normalize(req.query.size),
    category: normalize(req.query.category),
    locationId: positiveInteger(req.query.locationId),
    archived: req.query.archived === "include" || req.query.archived === "only" ? req.query.archived : "exclude",
    stockStatus,
    photoStatus:
      req.query.photoStatus === "with" || req.query.photoStatus === "without" ? req.query.photoStatus : "all",
    priceStatus:
      req.query.priceStatus === "priced" || req.query.priceStatus === "unpriced" ? req.query.priceStatus : "all",
    sort: req.query.sort === "newest" || req.query.sort === "name" ? req.query.sort : "brand",
    page,
    pageSize,
  };
}

export async function requireRetailCompany(req: Request, res: Response): Promise<number | null> {
  const companyId = Number(req.session.currentCompanyId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    sendNoCompanySelected(res);
    return null;
  }

  const [company] = await db
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);

  if (!company || company.companyType !== "retail") {
    res.status(403).json({ message: "Retail catalog is only available for Retail / Variant Inventory companies" });
    return null;
  }

  return companyId;
}
