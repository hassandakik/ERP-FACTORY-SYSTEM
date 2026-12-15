import type { Express } from "express";
import { and, eq } from "drizzle-orm";
import { storedFiles } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../auth";
import { db, pool } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { requireRetailLocationScope } from "./pos/retailLocationAccess";
import {
  buildCatalogWhere,
  parseCatalogQuery,
  positiveInteger,
  requireRetailCompany,
  type CatalogProductRow,
} from "./buildCatalogWhere";
import { readRetailCatalogOverview } from "./retailCatalogOverview";
import { readInventoryFilterFacets } from "./stock/retailInventoryFilterFacets";
import { assembleProducts } from "./retailCatalogRoutesAssembleProducts";
import { hasRetailReceiptFilters, retailReceiptVariantPredicate } from "../services/retail/retailReceiptFilters";
import { retailMediaEtag, retailMediaNotModified, retailMediaThumbnail } from "../services/retail/retailMediaResponse";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import {
  retailCatalogHeaderOrder,
  retailCatalogHeaderPredicate,
  retailCatalogHeaderExpression,
} from "../services/retail/retailCatalogHeaderQuery";
import { getSessionUserId } from "../lib/requestContext";

export function registerRetailCatalogRoutes(app: Express): void {
  // Product photos use the company file store, but retail users should not need
  // the generic files.download permission just to see catalog/POS imagery.
  // This endpoint is intentionally limited to image/* files in the selected
  // retail company and keeps legacy product-photo records working.
  app.get("/api/retail/media/:id", requireAuth, async (req, res) => {
    // Do not cache errors, including when this route is mounted outside the full app.
    res.setHeader("Cache-Control", "no-store");
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;

      const fileId = positiveInteger(req.params.id);
      if (!fileId) return res.status(404).json({ message: "Image not found" });

      const [file] = await db
        .select({
          id: storedFiles.id,
          fileName: storedFiles.fileName,
          displayName: storedFiles.displayName,
          fileType: storedFiles.fileType,
          fileData: storedFiles.fileData,
        })
        .from(storedFiles)
        .where(and(eq(storedFiles.id, fileId), eq(storedFiles.companyId, companyId)))
        .limit(1);

      if (!file || !file.fileType?.startsWith("image/")) {
        return res.status(404).json({ message: "Image not found" });
      }

      const thumbnail = req.query.size === "thumb";
      const etag = retailMediaEtag({
        userId: getSessionUserId(req),
        companyId,
        fileId,
        fileType: file.fileType,
        fileData: file.fileData,
        thumbnail,
      });
      // Authorization and the scoped file lookup MUST precede every 304.
      // Cache the bytes privately, but require authorization on each reuse.
      const markCacheable = () => {
        res.setHeader("Cache-Control", "private, no-cache, must-revalidate");
        res.removeHeader("Pragma");
        res.removeHeader("Expires");
        res.vary("Cookie");
        res.vary("Authorization");
        res.setHeader("ETag", etag);
      };
      if (retailMediaNotModified(req.get("If-None-Match"), etag)) {
        markCacheable();
        return res.status(304).end();
      }

      const original = Buffer.from(file.fileData, "base64");
      const media = thumbnail
        ? await retailMediaThumbnail(original, file.fileType)
        : { bytes: original, type: file.fileType, cacheable: true };
      if (media.cacheable) markCacheable();
      res.setHeader("Content-Type", media.type);
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${encodeURIComponent(file.displayName || file.fileName)}"`
      );
      res.setHeader("Content-Length", String(media.bytes.length));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(media.bytes);
      return;
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Location → category → brand browsing. Group the complete filtered catalog on the
  // server, not a paginated slice, so brands and categories never disappear on page 2.
  app.get("/api/retail/catalog-navigation", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const query = parseCatalogQuery(req);
      // Category and brand are drill-down selections; navigation must enumerate all
      // matches at the selected location under the other active search/stock filters.
      const where = buildCatalogWhere(companyId, { ...query, category: "", brandId: undefined, noBrand: false });
      const result = await pool.query<{
        category_key: string;
        category_name: string;
        brand_id: number | null;
        brand_name: string;
        product_count: string;
      }>(
        `SELECT
           COALESCE(LOWER(NULLIF(BTRIM(p.category), '')), '__uncategorized__') AS category_key,
           COALESCE(MIN(NULLIF(BTRIM(p.category), '')), 'Uncategorized') AS category_name,
           p.brand_id AS brand_id,
           COALESCE(b.name, 'Other / No Brand') AS brand_name,
           COUNT(*)::text AS product_count
         FROM retail_products p
         LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
         WHERE ${where.text}
         GROUP BY COALESCE(LOWER(NULLIF(BTRIM(p.category), '')), '__uncategorized__'),
                  p.brand_id, b.name
         ORDER BY category_name, brand_name`,
        where.params
      );
      const categories = new Map<
        string,
        {
          key: string;
          name: string;
          productCount: number;
          brands: Array<{ key: string; id: number | null; name: string; productCount: number }>;
        }
      >();
      for (const row of result.rows) {
        let category = categories.get(row.category_key);
        if (!category) {
          category = { key: row.category_key, name: row.category_name, productCount: 0, brands: [] };
          categories.set(row.category_key, category);
        }
        const count = Number(row.product_count);
        category.productCount += count;
        category.brands.push({
          key: row.brand_id === null ? "none" : String(row.brand_id),
          id: row.brand_id,
          name: row.brand_name,
          productCount: count,
        });
      }
      res.json({ categories: [...categories.values()] });
    } catch (error) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/retail/catalog-facets", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;

      if (req.query.scope === "inventory") {
        return res.json(await readInventoryFilterFacets(companyId, parseCatalogQuery(req)));
      }

      const includeArchived = req.query.overview === "1" && req.query.archived === "include";
      const activeClause = includeArchived ? "" : "AND active = true";
      const [colors, sizes, categories, overview] = await Promise.all([
        pool.query<{ color: string }>(
          `SELECT DISTINCT color
           FROM retail_product_variants
           WHERE company_id = $1 ${activeClause} AND NULLIF(BTRIM(color), '') IS NOT NULL
           ORDER BY color`,
          [companyId]
        ),
        pool.query<{ size: string }>(
          `SELECT DISTINCT size
           FROM retail_product_variants
           WHERE company_id = $1 ${activeClause} AND NULLIF(BTRIM(size), '') IS NOT NULL
           ORDER BY size`,
          [companyId]
        ),
        pool.query<{ category: string }>(
          `SELECT DISTINCT category
           FROM retail_products
           WHERE company_id = $1 ${activeClause} AND NULLIF(BTRIM(category), '') IS NOT NULL
           ORDER BY category`,
          [companyId]
        ),
        req.query.overview === "1" ? readRetailCatalogOverview(companyId) : Promise.resolve(undefined),
      ]);

      res.json({
        ...(overview ? { overview } : {}),
        colors: colors.rows.map((row) => row.color),
        sizes: sizes.rows.map((row) => row.size),
        categories: categories.rows.map((row) => row.category),
      });
    } catch (error) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/retail/products-page", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const query = parseCatalogQuery(req);
      const scope = await requireRetailLocationScope(req, res, companyId, query.locationId);
      if (!scope) return;
      query.allowedLocationIds = scope.locations;
      const where = buildCatalogWhere(companyId, query);
      const headers = retailCatalogHeaderContract.parse(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid column filters" });
      if (req.query.headerField !== undefined) {
        if (
          !retailCatalogHeaderContract.isField(req.query.headerField) ||
          typeof req.query.headerSearch !== "string" ||
          !/^\d+$/.test(String(req.query.headerOffset ?? "0"))
        )
          return res.status(400).json({ message: "Invalid column facet request" });
        const facetParams = [...where.params];
        const bindFacet = (value: unknown) => {
          facetParams.push(value);
          return `$${facetParams.length}`;
        };
        const field = req.query.headerField;
        const other = retailCatalogHeaderPredicate(headers, query, bindFacet, field);
        const expression = retailCatalogHeaderExpression(field, query, bindFacet);
        const search = req.query.headerSearch.trim();
        const searchPredicate = search
          ? `POSITION(${bindFacet(search.toLowerCase())} IN LOWER(COALESCE((${expression})::text, '(Blanks)'))) > 0`
          : null;
        const offset = Math.min(Number(req.query.headerOffset ?? 0), 10000);
        facetParams.push(76, offset);
        const result = await pool.query<{ value: string | number | null }>(
          `SELECT DISTINCT (${expression}) AS value
           FROM retail_products p
           LEFT JOIN retail_brands b ON b.id = p.brand_id AND b.company_id = p.company_id
           WHERE ${where.text}${other ? ` AND ${other}` : ""}${searchPredicate ? ` AND ${searchPredicate}` : ""}
           ORDER BY value ASC NULLS FIRST LIMIT $${facetParams.length - 1} OFFSET $${facetParams.length}`,
          facetParams
        );
        return res.json({
          values: result.rows.slice(0, 75).map((row) => (row.value === null ? null : String(row.value))),
          nextOffset: result.rows.length > 75 ? offset + 75 : null,
        });
      }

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
      if (!productIds.length) {
        return res.json({ items: [], total, page: safePage, pageSize: query.pageSize, totalPages });
      }

      // Restrict returned exact variants too, not just the paginated products.
      const detailParams: unknown[] = [companyId, productIds];
      const receiptClause = hasRetailReceiptFilters(query)
        ? "AND " +
          retailReceiptVariantPredicate(query, (value) => {
            detailParams.push(value);
            return "$" + detailParams.length;
          }).replaceAll("match_variant.", "v.")
        : "";
      const allowedParam = scope.locations !== null ? "$" + detailParams.push(scope.locations) : null;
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

      res.json({
        items: assembleProducts(detailResult.rows),
        total,
        page: safePage,
        pageSize: query.pageSize,
        totalPages,
      });
    } catch (error) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
