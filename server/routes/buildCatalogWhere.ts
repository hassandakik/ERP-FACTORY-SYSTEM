// Extracted from ./retailCatalogRoutes.ts to keep that module under the source-size cap.
import { normalizeSearchText } from "@shared/searchNormalization";
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { db } from "../db";
import {
  hasRetailReceiptFilters,
  parseRetailReceiptFilters,
  retailReceiptVariantPredicate,
  type RetailReceiptFilters,
} from "../services/retail/retailReceiptFilters";
import { sendNoCompanySelected } from "../lib/noCompanySelected";

export interface CatalogQuery extends RetailReceiptFilters {
  search: string;
  brandId?: number;
  noBrand: boolean;
  color: string;
  size: string;
  category: string;
  locationId?: number;
  /** Server-derived scope only; never populated from request query values. */
  allowedLocationIds?: number[] | null;
  archived: "exclude" | "include" | "only";
  stockStatus: "all" | "in" | "low" | "out";
  photoStatus?: "all" | "with" | "without";
  priceStatus?: "all" | "priced" | "unpriced";
  sort?: "newest" | "name" | "brand";
  page: number;
  pageSize: number;
}

export interface CatalogProductRow {
  product_id: number;
  code: string;
  name: string;
  category: string | null;
  description: string | null;
  image_urls: unknown;
  active: boolean;
  brand_id: number | null;
  brand_name: string | null;
  variant_id: number | null;
  color: string | null;
  size: string | null;
  variant_image_urls: unknown;
  barcode: string | null;
  barcode_source: string | null;
  sku: string | null;
  cost: string | number | null;
  selling_price: string | number | null;
  low_stock_threshold: string | number | null;
  variant_active: boolean | null;
  location_id: number | null;
  location_name: string | null;
  quantity: string | number | null;
}

function normalize(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

export function positiveInteger(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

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

/** Exact variant projection shared by product eligibility and displayed aggregate headers. */
export function buildCatalogVariantPredicate(query: CatalogQuery, add: (value: unknown) => string): string {
  const clauses = ["match_variant.company_id = p.company_id", "match_variant.product_id = p.id"];
  if (query.archived === "exclude") clauses.push("match_variant.active = true");
  if (hasRetailReceiptFilters(query)) clauses.push(retailReceiptVariantPredicate(query, add));
  if (query.search) {
    const raw = add(query.search);
    const compact = normalizeSearchText(query.search);
    const normalized = compact ? add(compact) : null;
    const productText = "LOWER(CONCAT_WS(' ', p.code, p.name, COALESCE(b.name, 'Other / No Brand')))";
    const variantText =
      "LOWER(CONCAT_WS(' ', match_variant.color, match_variant.size, match_variant.barcode, COALESCE(match_variant.sku, '')))";
    const match = (field: string) =>
      `POSITION(${raw} IN ${field}) > 0${normalized ? ` OR POSITION(${normalized} IN regexp_replace(${field}, '[^[:alnum:]]+', '', 'g')) > 0` : ""}`;
    clauses.push(`(${match(productText)} OR ${match(variantText)})`);
  }
  const photoFiltered = buildPhotoFiltered(query);
  if (photoFiltered) {
    const hasPhoto = `(EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(p.image_urls) AS product_photo(url)
      WHERE BTRIM(product_photo.url) <> '') OR EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(match_variant.image_urls) AS variant_photo(url)
      WHERE BTRIM(variant_photo.url) <> ''))`;
    clauses.push(query.photoStatus === "with" ? hasPhoto : `NOT ${hasPhoto}`);
  }
  if (query.priceStatus === "priced" || query.priceStatus === "unpriced")
    clauses.push(
      query.priceStatus === "priced" ? "match_variant.selling_price > 0" : "match_variant.selling_price <= 0"
    );
  if (query.color) clauses.push(`LOWER(BTRIM(match_variant.color)) = ${add(query.color)}`);
  if (query.size) clauses.push(`LOWER(BTRIM(match_variant.size)) = ${add(query.size)}`);
  if (query.allowedLocationIds != null) {
    clauses.push(
      `EXISTS (SELECT 1 FROM retail_variant_inventory scoped_inventory WHERE scoped_inventory.company_id = match_variant.company_id AND scoped_inventory.variant_id = match_variant.id AND scoped_inventory.location_id = ANY(${add(query.allowedLocationIds)}::int[]))`
    );
  }
  function inventoryLocationClause(alias: "low_inventory" | "stock_inventory") {
    return query.locationId
      ? `AND ${alias}.location_id = ${add(query.locationId)}`
      : query.allowedLocationIds != null
        ? `AND ${alias}.location_id = ANY(${add(query.allowedLocationIds)}::int[])`
        : "";
  }
  if (query.locationId) {
    clauses.push(`EXISTS (
      SELECT 1 FROM retail_variant_inventory assigned_inventory
      WHERE assigned_inventory.company_id = match_variant.company_id
        AND assigned_inventory.variant_id = match_variant.id
        AND assigned_inventory.location_id = ${add(query.locationId)}
    )`);
  }
  if (query.stockStatus === "low") {
    const locationClause = inventoryLocationClause("low_inventory");
    clauses.push(`EXISTS (
      SELECT 1 FROM retail_variant_inventory low_inventory
      WHERE low_inventory.company_id = match_variant.company_id
        AND low_inventory.variant_id = match_variant.id ${locationClause}
        AND low_inventory.quantity > 0
        AND low_inventory.quantity <= match_variant.low_stock_threshold
    )`);
  } else if (query.stockStatus === "in" || query.stockStatus === "out") {
    const locationClause = inventoryLocationClause("stock_inventory");
    const comparator = query.stockStatus === "in" ? "> 0" : "<= 0";
    clauses.push(`COALESCE((
      SELECT SUM(stock_inventory.quantity) FROM retail_variant_inventory stock_inventory
      WHERE stock_inventory.company_id = match_variant.company_id
        AND stock_inventory.variant_id = match_variant.id ${locationClause}
    ), 0) ${comparator}`);
  }
  return clauses.join(" AND ");
}

function buildPhotoFiltered(query: CatalogQuery) {
  return query.photoStatus === "with" || query.photoStatus === "without";
}

/** matchVariantRows is for facet queries joining the exact variant as match_variant. */
export function buildCatalogWhere(companyId: number, query: CatalogQuery, matchVariantRows = false) {
  const params: unknown[] = [];
  const add = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  const where: string[] = [`p.company_id = ${add(companyId)}`];
  // Archived styles keep their sales and movement history but are hidden from day-to-day browsing.
  if (query.archived === "exclude") where.push("p.active = true");
  if (query.archived === "only") {
    where.push(`(p.active = false OR EXISTS (
      SELECT 1 FROM retail_product_variants archived_variant
      WHERE archived_variant.company_id = p.company_id
        AND archived_variant.product_id = p.id
        AND archived_variant.active = false
    ))`);
  }

  if (query.noBrand) where.push("(p.brand_id IS NULL OR b.is_no_brand = true)");
  else if (query.brandId) where.push(`p.brand_id = ${add(query.brandId)}`);
  if (query.category === "__uncategorized__") {
    where.push("NULLIF(BTRIM(p.category), '') IS NULL");
  } else if (query.category) {
    where.push(`LOWER(BTRIM(p.category)) = ${add(query.category)}`);
  }
  // Location, color, size and stock filters must refer to the SAME exact
  // variant. Independent EXISTS checks could show a size held in another
  // location and leave the selected location's item card empty.
  const photoFiltered = query.photoStatus === "with" || query.photoStatus === "without";
  const priceFiltered = query.priceStatus === "priced" || query.priceStatus === "unpriced";
  if (
    matchVariantRows ||
    priceFiltered ||
    query.search ||
    query.color ||
    query.size ||
    query.locationId ||
    query.allowedLocationIds != null ||
    query.stockStatus !== "all" ||
    photoFiltered ||
    hasRetailReceiptFilters(query)
  ) {
    const variantPredicate = buildCatalogVariantPredicate(query, add);
    if (matchVariantRows) {
      where.push(variantPredicate);
    } else {
      where.push(`EXISTS (
        SELECT 1 FROM retail_product_variants match_variant
        WHERE ${variantPredicate}
      )`);
    }
  }

  return { text: where.join(" AND "), params };
}
