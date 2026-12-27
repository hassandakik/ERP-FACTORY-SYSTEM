import { pool } from "../../db";
import type { CatalogQuery, CatalogProductRow, buildCatalogWhere } from "../retail-fashion/retailCatalogFilters";
import type { RetailCatalogHeaders } from "@shared/retailCatalogHeaderFilters";
import { retailCatalogHeaderOrder, retailCatalogHeaderPredicate } from "./retailCatalogHeaderQuery";
import { hasRetailReceiptFilters, retailReceiptVariantPredicate } from "./retailReceiptFilters";

export async function readCatalogPage(
  companyId: number,
  query: CatalogQuery,
  where: ReturnType<typeof buildCatalogWhere>,
  headers: RetailCatalogHeaders,
  allowedLocations: number[] | null
) {
  const countParams = [...where.params];
  const bindCount = (value: unknown) => {
    countParams.push(value);
    return `$${countParams.length}`;
  };
  const countPredicate = retailCatalogHeaderPredicate(headers, query, bindCount);
  const countWhere = countPredicate ? `${where.text} AND ${countPredicate}` : where.text;

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
         FROM retail_products p
         LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
         WHERE ${countWhere}`,
    countParams
  );
  const total = Number(countResult.rows[0]?.count ?? 0);
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
  const safePage = totalPages === 0 ? 1 : Math.min(query.page, totalPages);
  const offset = (safePage - 1) * query.pageSize;
  const pageParams = [...where.params];
  const bindPage = (value: unknown) => {
    pageParams.push(value);
    return `$${pageParams.length}`;
  };
  const pagePredicate = retailCatalogHeaderPredicate(headers, query, bindPage);
  const pageWhere = pagePredicate ? `${where.text} AND ${pagePredicate}` : where.text;

  const defaultOrder =
    query.sort === "newest"
      ? "p.id DESC"
      : query.sort === "name"
        ? "LOWER(p.name), p.id"
        : "LOWER(COALESCE(b.name, '')), LOWER(p.name), p.id";
  const orderBy = retailCatalogHeaderOrder(headers, query, bindPage, defaultOrder);
  pageParams.push(query.pageSize, offset);
  const limitParam = `$${pageParams.length - 1}`;
  const offsetParam = `$${pageParams.length}`;
  const idResult = await pool.query<{ id: number }>(
    `SELECT p.id
         FROM retail_products p
         LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
         WHERE ${pageWhere}
         ORDER BY ${orderBy}
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
    pageParams
  );
  const productIds = idResult.rows.map((row) => row.id);

  const rows = productIds.length ? await readPageVariants(companyId, query, productIds, allowedLocations) : [];
  return { rows, total, safePage, totalPages };
}
async function readPageVariants(
  companyId: number,
  query: CatalogQuery,
  productIds: number[],
  allowedLocations: number[] | null
) {
  // Restrict returned exact variants too, not just the paginated products.
  const detailParams: unknown[] = [companyId, productIds];
  const receiptClause = hasRetailReceiptFilters(query)
    ? "AND " +
      retailReceiptVariantPredicate(query, (value) => {
        detailParams.push(value);
        return "$" + detailParams.length;
      }).replaceAll("match_variant.", "v.")
    : "";
  const allowedParam = allowedLocations !== null ? "$" + detailParams.push(allowedLocations) : null;
  const scopedVariantClause = allowedParam
    ? `AND EXISTS (SELECT 1 FROM retail_variant_inventory scoped_inventory WHERE scoped_inventory.company_id = p.company_id AND scoped_inventory.variant_id = v.id AND scoped_inventory.location_id = ANY(${allowedParam}::int[]))`
    : "";
  const scopedStockClause = allowedParam ? `AND i.location_id = ANY(${allowedParam}::int[])` : "";
  const detailResult = await pool.query<CatalogProductRow>(
    `SELECT
           p.id AS product_id,
           p.code,
           p.name,
           p.category,
           p.description,
           p.image_urls,
           p.active,
           b.id AS brand_id,
           b.name AS brand_name,
           v.id AS variant_id,
           v.color,
           v.size,
           v.image_urls AS variant_image_urls,
           v.barcode,
           v.barcode_source,
           v.sku,
           v.cost,
           v.selling_price,
           v.low_stock_threshold,
           v.active AS variant_active,
           i.location_id,
           l.name AS location_name,
           i.quantity
         FROM retail_products p
         LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
         LEFT JOIN retail_product_variants v ON v.product_id = p.id AND v.company_id = p.company_id ${scopedVariantClause}
         LEFT JOIN retail_variant_inventory i ON i.variant_id = v.id AND i.company_id = p.company_id ${scopedStockClause}
         LEFT JOIN locations l ON l.id = i.location_id AND l.company_id = p.company_id
         WHERE p.company_id = $1 AND p.id = ANY($2::int[]) ${receiptClause}
         ORDER BY ARRAY_POSITION($2::int[], p.id), v.color, v.size, l.name`,
    detailParams
  );
  return detailResult.rows;
}
