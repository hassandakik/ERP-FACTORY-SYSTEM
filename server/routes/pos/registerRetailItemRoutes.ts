import { HttpError } from "../../lib/httpError";
// Extracted from ./registerRetailCartRoutes.ts
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import { requireRetailLocationScope } from "./retailLocationAccess";
import type { Express, Request } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import { retailBrands, retailProducts, retailProductVariants, retailVariantInventory } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { ensureCompanyLocation, requireRetailCompany, toNumber } from "./retailPosContext";
import { roundRetailMoney } from "../../services/retail/retail-pricing/retailPricing";
import {
  bestPromotionForLine,
  listActiveRetailPromotions,
  type RetailPromotionRow,
} from "../../services/retail/retail-promotions/retailPromotions";
import { resolveRetailItemImages } from "../../services/retail/retail-sale/retailSaleService";
import { retailSellableQuantitySql } from "../../services/retail/retailSackPosAvailability";

export function registerRetailItemRoutes(app: Express) {
  app.get("/api/pos/retail/items", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const locationId = Number(req.query.locationId);
      if (!Number.isInteger(locationId) || locationId <= 0)
        return res.status(400).json({ message: "Location is required" });
      const scope = await requireRetailLocationScope(req, res, companyId, locationId);
      if (!scope) return;
      await ensureCompanyLocation(companyId, locationId);
      const { rows, facets, browse, limit } = await browseItems(companyId, locationId, req.query);
      const promotions = await listActiveRetailPromotions(companyId);
      const items = rows.slice(0, limit).map((row) => {
        const { variantImageUrls, productImageUrls, ...rest } = row;
        const price = toNumber(row.price);
        const { promotion, promotionPrice, promotionRow } = promotionForRetailItem(promotions, row, price);
        return {
          ...rest,
          imageUrls: resolveRetailItemImages(variantImageUrls, productImageUrls),
          brand: row.brand ?? "Other / No Brand",
          price,
          quantity: toNumber(row.quantity),
          promotion:
            promotion && promotionPrice !== null
              ? {
                  id: promotion.id,
                  name: promotionRow?.name ?? "Promotion",
                  discountType: promotion.discountType,
                  value: promotion.value,
                  promotionPrice,
                }
              : null,
        };
      });
      res.json(browse ? { items, facets: facets[0], more: rows.length > limit } : items);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}

function promotionForRetailItem(
  promotions: RetailPromotionRow[],
  row: { variantId: number; productId: number; brandId: number | null },
  price: number
) {
  const promotion = promotions.length
    ? bestPromotionForLine(
        promotions,
        { variantId: row.variantId, productId: row.productId, brandId: row.brandId ?? null },
        price
      )
    : null;
  const promotionRow = promotion ? (promotions.find((entry) => entry.id === promotion.id) ?? null) : null;
  const promotionPrice = promotion
    ? promotion.discountType === "percent"
      ? roundRetailMoney(price * (1 - promotion.value / 100), 2)
      : Math.max(0, roundRetailMoney(price - promotion.value, 2))
    : null;
  return { promotion, promotionPrice, promotionRow };
}

function scopedItems(companyId: number, locationId: number, sellable: ReturnType<typeof retailSellableQuantitySql>) {
  return db
    .select({
      variantId: sql<number>`${retailProductVariants.id}`.as("variant_id"),
      productId: retailProducts.id,
      code: retailProducts.code,
      name: retailProducts.name,
      category: retailProducts.category,
      brand: sql<string | null>`${retailBrands.name}`.as("brand_name"),
      brandId: retailProducts.brandId,
      color: retailProductVariants.color,
      variantImageUrls: sql<string[]>`${retailProductVariants.imageUrls}`.as("variant_images"),
      productImageUrls: retailProducts.imageUrls,
      size: retailProductVariants.size,
      sku: retailProductVariants.sku,
      barcode: retailProductVariants.barcode,
      price: retailProductVariants.sellingPrice,
      quantity: sellable.as("sellable"),
    })
    .from(retailProductVariants)
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
    .leftJoin(
      retailVariantInventory,
      and(
        eq(retailVariantInventory.variantId, retailProductVariants.id),
        eq(retailVariantInventory.locationId, locationId),
        eq(retailVariantInventory.companyId, companyId)
      )
    );
}
type Stock = ReturnType<typeof stockTable>;
function browseFilters(stock: Stock, query: Request["query"], search: string) {
  return and(
    query.category ? eq(stock.category, String(query.category)) : undefined,
    query.color ? eq(stock.color, String(query.color)) : undefined,
    query.size ? eq(stock.size, String(query.size)) : undefined,
    query.brand ? sql`coalesce(${stock.brand}, 'Other / No Brand') = ${String(query.brand)}` : undefined,
    search
      ? or(
          punctuationInsensitiveSearch(stock.name, search),
          punctuationInsensitiveSearch(stock.category, search),
          punctuationInsensitiveSearch(stock.code, search),
          punctuationInsensitiveSearch(stock.sku, search),
          punctuationInsensitiveSearch(stock.barcode, search),
          punctuationInsensitiveSearch(stock.color, search),
          punctuationInsensitiveSearch(stock.size, search),
          punctuationInsensitiveSearch(stock.brand, search)
        )
      : undefined
  );
}
function browseFacets(stock: Stock) {
  return db
    .select({
      category: sql<string[]>`array_agg(distinct ${stock.category})`,
      color: sql<string[]>`array_agg(distinct ${stock.color})`,
      size: sql<string[]>`array_agg(distinct ${stock.size})`,
      brand: sql<string[]>`array_agg(distinct coalesce(${stock.brand}, 'Other / No Brand'))`,
    })
    .from(stock);
}

async function browseItems(companyId: number, locationId: number, query: Request["query"]) {
  const search = String(query.search ?? "").trim();
  const limit = Math.floor(Math.min(Math.max(Number(query.limit) || 40, 1), 100));
  const inStockOnly = query.inStockOnly === "true";

  const browse = query.browse === "true";
  const offset = browse ? Number(query.offset ?? 0) : 0;
  if (!Number.isSafeInteger(offset) || offset < 0) throw new HttpError(400, "Invalid offset");
  const stock = stockTable(companyId, locationId, inStockOnly);
  const facets = browse && query.facets === "true" ? await browseFacets(stock) : [];
  const rows = await db
    .select()
    .from(stock)
    .where(browseFilters(stock, query, search))
    .orderBy(stock.name, stock.color, stock.size, stock.variantId)
    .offset(offset)
    .limit(browse ? limit + 1 : limit);

  return { rows, facets, browse, limit };
}
function stockTable(companyId: number, locationId: number, inStockOnly: boolean) {
  const sellable = retailSellableQuantitySql(
    companyId,
    sql`${retailProductVariants.id}`,
    sql`${locationId}`,
    sql`${retailVariantInventory.quantity}`
  );
  const stockScope = and(
    eq(retailProductVariants.companyId, companyId),
    eq(retailProducts.companyId, companyId),
    eq(retailProductVariants.active, true),
    eq(retailProducts.active, true),
    // Apply before LIMIT; missing inventory rows and nonpositive quantities are excluded.
    inStockOnly ? sql`${sellable} > 0` : undefined
  );
  return scopedItems(companyId, locationId, sellable).where(stockScope).as("stock");
}
