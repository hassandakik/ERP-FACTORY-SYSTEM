import { contentDisposition } from "../lib/contentDisposition";
import type { Express } from "express";
import { and, eq } from "drizzle-orm";
import { storedFiles } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../auth";
import { db, pool } from "../db";
import { sendHttpError } from "../lib/httpHandlers";
import { requireRetailLocationScope } from "./pos/retailLocationAccess";
import { parseCatalogQuery, requireRetailCompany } from "./buildCatalogWhere";
import { buildCatalogWhere } from "../services/retail-fashion/retailCatalogFilters";
import { readRetailCatalogOverview } from "../services/retail/retailCatalogOverview";
import { readInventoryFilterFacets } from "./stock/retailInventoryFilterFacets";
import { assembleProducts } from "./retailCatalogRoutesAssembleProducts";
import { retailMediaEtag, retailMediaNotModified } from "../services/retail/retailMediaResponse";
import { readRetailThumbnail, storedFileVersion, type RetailPhotoRow } from "../services/retail/retailThumbnailCache";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import {
  retailCatalogHeaderPredicate,
  retailCatalogHeaderExpression,
} from "../services/retail/retailCatalogHeaderQuery";
import { getSessionUserId } from "../lib/requestContext";
import type { Request, Response } from "express";
import { readCatalogPage } from "../services/retail/readCatalogPage";
import { parseId } from "../lib/parseId";

export function registerRetailCatalogRoutes(app: Express): void {
  app.get("/api/retail/media/:id", requireAuth, (req, res) => serveCatalogMedia(req, res));
  app.get("/api/retail/catalog-navigation", requireAuth, requireNonPOS, (req, res) => readCatalogNavigation(req, res));
  app.get("/api/retail/catalog-facets", requireAuth, requireNonPOS, (req, res) => readCatalogFacets(req, res));
  app.get("/api/retail/products-page", requireAuth, requireNonPOS, (req, res) => serveProductPage(req, res));
}

// Product photos use the company file store, but retail users should not need
// the generic files.download permission just to see catalog/POS imagery.
// This endpoint is intentionally limited to image/* files in the selected
// retail company and keeps legacy product-photo records working.
async function serveCatalogMedia(req: Request, res: Response) {
  // Do not cache errors, including when this route is mounted outside the full app.
  res.setHeader("Cache-Control", "no-store");
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;

    const fileId = parseId(req.params.id);
    if (!fileId) return res.status(404).json({ message: "Image not found" });

    const file = await findCompanyPhoto(companyId, fileId);
    if (!file) return res.status(404).json({ message: "Image not found" });

    const thumbnail = req.query.size === "thumb";
    const photo = { companyId, id: fileId, type: file.type, version: file.version };
    const media = await readPhoto(photo, thumbnail);
    if (!media) return res.status(404).json({ message: "Image not found" });
    const etag = retailMediaEtag({
      userId: getSessionUserId(req),
      companyId,
      fileId,
      fileType: file.type,
      fileData: media.fingerprint,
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

    if (media.cacheable) markCacheable();
    res.setHeader("Content-Type", media.type);
    res.setHeader("Content-Disposition", contentDisposition(file.name, "inline"));
    res.setHeader("Content-Length", String(media.bytes.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(media.bytes);
    return;
  } catch (error: unknown) {
    return sendHttpError(res, error);
  }
}

/** An image in the company's file store; anything else, or another company's file, is not found. */
async function findCompanyPhoto(companyId: number, fileId: number) {
  const [file] = await db
    .select({
      fileName: storedFiles.fileName,
      displayName: storedFiles.displayName,
      fileType: storedFiles.fileType,
      version: storedFileVersion,
    })
    .from(storedFiles)
    .where(and(eq(storedFiles.id, fileId), eq(storedFiles.companyId, companyId)))
    .limit(1);
  if (!file?.fileType?.startsWith("image/")) return null;
  return { name: file.displayName || file.fileName, type: file.fileType, version: file.version };
}

async function readPhoto(photo: RetailPhotoRow, thumbnail: boolean) {
  if (thumbnail) return readRetailThumbnail(photo);
  const [file] = await db
    .select({ data: storedFiles.fileData })
    .from(storedFiles)
    .where(and(eq(storedFiles.id, photo.id), eq(storedFiles.companyId, photo.companyId)))
    .limit(1);
  if (!file) return null;
  return { bytes: Buffer.from(file.data, "base64"), type: photo.type, cacheable: true, fingerprint: file.data };
}

// Location → category → brand browsing. Group the complete filtered catalog on the
// server, not a paginated slice, so brands and categories never disappear on page 2.
async function readCatalogNavigation(req: Request, res: Response) {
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
    sendHttpError(res, error);
  }
}

async function readCatalogFacets(req: Request, res: Response) {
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
    sendHttpError(res, error);
  }
}

async function serveProductPage(req: Request, res: Response) {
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

    const { rows, total, safePage, totalPages } = await readCatalogPage(
      companyId,
      query,
      where,
      headers,
      scope.locations
    );
    res.json({
      items: rows.length ? assembleProducts(rows) : [],
      total,
      page: safePage,
      pageSize: query.pageSize,
      totalPages,
    });
  } catch (error) {
    sendHttpError(res, error);
  }
}
