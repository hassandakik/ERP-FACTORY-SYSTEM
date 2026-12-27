import { pool } from "../../db";
import type { parseCatalogQuery } from "../buildCatalogWhere";
import { buildCatalogWhere } from "../../services/retail-fashion/retailCatalogFilters";

/** Attribute choices use the exact same variant/stock predicate as the paginated catalog.
 * The query is not paginated, and never widens a location to the whole company. */
export async function readInventoryFilterFacets(companyId: number, query: ReturnType<typeof parseCatalogQuery>) {
  const where = buildCatalogWhere(
    companyId,
    {
      ...query,
      search: "",
      color: "",
      size: "",
      category: "",
      brandId: undefined,
      noBrand: false,
      photoStatus: "all",
    },
    true
  );
  const result = await pool.query<{
    colors: string[] | null;
    sizes: string[] | null;
    categories: string[] | null;
    brand_keys: string[] | null;
    has_uncategorized: boolean | null;
  }>(
    `
    WITH matching AS (
      SELECT match_variant.color, match_variant.size, NULLIF(BTRIM(p.category), '') AS category,
             CASE WHEN p.brand_id IS NULL OR b.is_no_brand = true THEN 'none'
                  ELSE p.brand_id::text END AS brand_key
      FROM retail_products p
      JOIN retail_product_variants match_variant
        ON match_variant.product_id = p.id AND match_variant.company_id = p.company_id
      LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
      WHERE ${where.text}
    )
    SELECT array_agg(DISTINCT color ORDER BY color) FILTER (WHERE NULLIF(BTRIM(color), '') IS NOT NULL) AS colors,
           array_agg(DISTINCT size ORDER BY size) FILTER (WHERE NULLIF(BTRIM(size), '') IS NOT NULL) AS sizes,
           array_agg(DISTINCT category ORDER BY category) FILTER (WHERE category IS NOT NULL) AS categories,
           array_agg(DISTINCT brand_key ORDER BY brand_key) AS brand_keys,
           bool_or(category IS NULL) AS has_uncategorized
    FROM matching`,
    where.params
  );
  const row = result.rows[0];
  return {
    colors: row?.colors ?? [],
    sizes: row?.sizes ?? [],
    categories: row?.categories ?? [],
    brandKeys: row?.brand_keys ?? [],
    hasUncategorized: row?.has_uncategorized ?? false,
  };
}
