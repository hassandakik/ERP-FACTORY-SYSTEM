import { normalizeSearchText } from "@shared/searchNormalization";
import type { Express, NextFunction, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { pool } from "../../db";
import { getClientDate } from "../../lib/dateUtils";
import { parsePositiveInt } from "../../lib/listPagination";
import { productionBaleDateSql, productionBaleEligibleSql } from "../../services/factory/productionBaleScope";
import {
  hasStockEntryHistoryHeaderParams,
  parseStockEntryHistoryHeaders,
  readStockEntryHistoryFacet,
  stockEntryHistoryHeaderWhere,
} from "../../services/factory/stockEntryHistoryHeaderSql";

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 250;
const SCREEN_FULL_LOAD_LIMIT = 9999;
const GROUP_ORDER_SQL = `
  "stockEntryDate" DESC,
  "locationName" ASC NULLS LAST,
  "workerName" ASC NULLS LAST,
  "productName" ASC NULLS LAST,
  "erpLocationId" ASC NULLS LAST,
  "workerId" ASC NULLS LAST,
  "productId" ASC NULLS LAST,
  "articleCode" ASC NULLS LAST
`;

function wantsPagination(req: Request): boolean {
  return (
    req.query.pagination === "1" ||
    req.query.page !== undefined ||
    req.query.limit !== undefined ||
    req.query.pageSize !== undefined ||
    req.query.offset !== undefined
  );
}

function parsePagination(req: Request): { page: number; limit: number; offset: number } {
  const requestedLimit = parsePositiveInt(req.query.limit ?? req.query.pageSize, DEFAULT_PAGE_SIZE);
  const limit =
    requestedLimit === SCREEN_FULL_LOAD_LIMIT ? SCREEN_FULL_LOAD_LIMIT : Math.min(MAX_PAGE_SIZE, requestedLimit);
  if (req.query.offset !== undefined) {
    const offset = Math.max(0, Number.parseInt(String(req.query.offset), 10) || 0);
    return { page: Math.floor(offset / limit) + 1, limit, offset };
  }
  const page = parsePositiveInt(req.query.page, 1);
  return { page, limit, offset: (page - 1) * limit };
}

function parseCsvPositiveIds(value: unknown): number[] {
  if (typeof value !== "string" || !value.trim()) return [];
  const seen = new Set<number>();
  for (const raw of value.split(",")) {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) seen.add(parsed);
  }
  return [...seen];
}

function parseCsvStrings(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    ),
  ];
}

function parseGroupConditions(query: Request["query"], bindValue: (value: unknown) => string): string[] | null {
  const conditions: string[] = [];
  if (query.workerId === "null") conditions.push("fb.finalized_by IS NULL");
  if (query.productId === "null") conditions.push("fb.product_id IS NULL");
  if (query.locationId === "null") conditions.push("fb.erp_location_id IS NULL");
  if (query.groupLabels === undefined) return conditions;

  let labels: unknown;
  try {
    labels = JSON.parse(String(query.groupLabels));
  } catch {
    return null;
  }
  if (
    !Array.isArray(labels) ||
    labels.length !== 3 ||
    labels.some((value) => value !== null && typeof value !== "string")
  )
    return null;

  const expressions = [
    "COALESCE(fw.full_name, fb.worker_name)",
    "COALESCE(fbp.name, fb.product_name, fb.article_code, 'Unknown')",
    "COALESCE(fbp.article_code, fb.article_code)",
  ];
  labels.forEach((label, index) => conditions.push(`${expressions[index]} IS NOT DISTINCT FROM ${bindValue(label)}`));
  return conditions;
}

type HistoryRequest = {
  isPrivileged: boolean;
  startDate: string;
  endDate: string;
  workerIds: number[];
  workerCategoryIds: number[];
  productIds: number[];
  locationIds: number[];
  categoryIds: number[];
  statuses: string[];
  search: string;
  includeUnassigned: boolean;
  lite: boolean;
} & ReturnType<typeof parsePagination>;

/** The toolbar scope and page of one paged history request (dates default to the client's today). */
function readHistoryRequest(req: Request): HistoryRequest {
  const { query, session } = req;
  const userRole = String(session.currentRole || session.factoryRole || "");
  const today = getClientDate(req);
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    isPrivileged: ["Admin", "Owner", "Manager", "Developer"].includes(userRole),
    startDate: text(query.startDate) || today,
    endDate: text(query.endDate) || today,
    workerIds: parseCsvPositiveIds(query.workerId),
    workerCategoryIds: parseCsvPositiveIds(query.workerCategoryId),
    productIds: parseCsvPositiveIds(query.productId),
    locationIds: parseCsvPositiveIds(query.locationId),
    categoryIds: parseCsvPositiveIds(query.categoryId),
    statuses: parseCsvStrings(query.status),
    search: text(query.search).trim(),
    includeUnassigned: query.includeUnassigned !== "false",
    lite: query.lite === "1",
    ...parsePagination(req),
  };
}

function sendNoStore(res: Response, body: unknown) {
  return res.set("Cache-Control", "private, no-store").json(body);
}

/**
 * The page payload. `total` counts the groups that match the toolbar and any
 * column rules, so paging follows the filtered groups; the bale and weight
 * totals cover the same matching groups.
 */
function sendHistoryPage(
  res: Response,
  row: Record<string, unknown> | undefined,
  options: { page: number; limit: number; header: boolean }
) {
  const { page, limit } = options;
  const total = Number(row?.total || 0);
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Size", String(limit));
  res.setHeader("X-Total-Pages", String(totalPages));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");
  const body = {
    items: Array.isArray(row?.items) ? row.items : [],
    total,
    totalBales: Number(row?.totalBales || 0),
    totalWeight: Number(row?.totalWeight || 0),
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  };
  return options.header ? sendNoStore(res, body) : res.json(body);
}

export function registerFactoryStockEntryHistoryPaginationRoutes(app: Express): void {
  app.get(
    "/api/factory/bales/stock-entry-history",
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      if (!wantsPagination(req)) {
        // Column rules exist only for the paged list; the legacy array would ignore them.
        if (hasStockEntryHistoryHeaderParams(req.query))
          return res.status(400).json({ message: "Column filters need a paged request" });
        return next();
      }

      try {
        const session = req.session;
        const companyId = session.factoryCompanyId || session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const history = readHistoryRequest(req);
        const { startDate, endDate, workerIds, workerCategoryIds, productIds, locationIds } = history;
        const { categoryIds, statuses, search, includeUnassigned, lite, page, limit, offset } = history;
        const header = parseStockEntryHistoryHeaders(req.query);
        if (!header) return res.status(400).json({ message: "Invalid stock entry history column filters" });

        const values: unknown[] = [];
        const bind = (value: unknown): string => {
          values.push(value);
          return `$${values.length}`;
        };

        const companyParam = bind(companyId);
        const productionDate = productionBaleDateSql("fb");
        const conditions = parseGroupConditions(req.query, bind);
        if (!conditions) return res.status(400).json({ message: "Invalid history group labels" });
        conditions.push(`fb.company_id = ${companyParam}`, `${productionDate} IS NOT NULL`);
        // Exact/reference searches are global across production dates. A selected
        // day must not make a valid bale disappear from Stock Entry History.
        if (!search || req.query.scopeDate === "1") {
          conditions.push(
            `${productionDate} >= ${bind(startDate)}::date`,
            `${productionDate} <= ${bind(endDate)}::date`
          );
        }

        if (!(history.isPrivileged && search)) conditions.push(productionBaleEligibleSql("fb"));
        if (workerIds.length > 0) {
          const placeholders = workerIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.finalized_by IN (${placeholders})`);
        }
        if (workerCategoryIds.length > 0) {
          const workerCategoryPlaceholders = workerCategoryIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.finalized_by IN (
            SELECT category_worker.id
            FROM factory_worker_categories fwc
            CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(fwc.worker_ids, '[]'::jsonb)) AS category_ids(worker_id)
            INNER JOIN factory_workers category_worker
              ON category_worker.id = category_ids.worker_id::int
              AND category_worker.company_id = ${companyParam}
              AND category_worker.active = TRUE
            WHERE fwc.id IN (${workerCategoryPlaceholders})
              AND fwc.company_id = ${companyParam}
          )`);
        }
        if (productIds.length > 0) {
          const placeholders = productIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.product_id IN (${placeholders})`);
        }
        if (locationIds.length > 0) {
          const placeholders = locationIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.erp_location_id IN (${placeholders})`);
        }
        if (categoryIds.length === 1) {
          conditions.push(`fbp.category_id = ${bind(categoryIds[0])}`);
        } else if (categoryIds.length > 1) {
          const placeholders = categoryIds.map((id) => bind(id)).join(", ");
          conditions.push(`fbp.category_id IN (${placeholders})`);
        }
        if (statuses.length > 0) {
          const placeholders = statuses.map((status) => bind(status)).join(", ");
          conditions.push(`fb.status IN (${placeholders})`);
        }
        if (search) {
          const rawParam = bind(`%${search.toLowerCase()}%`);
          const compactParam = bind(`%${normalizeSearchText(search)}%`);
          conditions.push(`(
            LOWER(fb.reference_number) LIKE ${rawParam}
            OR regexp_replace(lower(COALESCE(fb.reference_number, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
          )`);
        }
        if (!includeUnassigned) conditions.push(`fb.finalized_by IS NOT NULL`);
        if (header.active) conditions.push(stockEntryHistoryHeaderWhere(header, bind));
        if (header.facet)
          return sendNoStore(
            res,
            await readStockEntryHistoryFacet(conditions, values, bind, { companyParam, facet: header.facet })
          );

        const limitParam = bind(limit);
        const offsetParam = bind(offset);
        // Stock Entry historically copied entryDate (00:00) into finalized_at. For rows
        // created by the Stock Entry flow, created_at is the real action timestamp.
        // Keep historical/imported data untouched by requiring its attribution snapshot.
        const effectiveFinalizedAtSql = `CASE
          WHEN fb.finalized_at IS NOT NULL
            AND fb.stock_entry_date IS NOT NULL
            AND fb.finalized_at = fb.stock_entry_date::timestamp
            AND fb.created_at IS NOT NULL
            AND fb.created_at <> fb.finalized_at
            AND EXISTS (
              SELECT 1
              FROM factory_bale_production_attributions fbpa
              WHERE fbpa.bale_id = fb.id
                AND fbpa.company_id = ${companyParam}
            )
          THEN fb.created_at
          ELSE fb.finalized_at
        END`;
        // factory_bales timestamps are stored as UTC clock values without a timezone.
        // Attach UTC explicitly so browsers convert them to the user's local time correctly.
        const finalizedAtJsonSql = `(${effectiveFinalizedAtSql}) AT TIME ZONE 'UTC'`;
        const balesProjection = lite
          ? `'[]'::jsonb AS bales`
          : `JSONB_AGG(JSONB_BUILD_OBJECT(
              'id', fb.id,
              'referenceNumber', fb.reference_number,
              'weightKg', fb.weight_kg,
              'status', fb.status,
              'finalizedAt', ${finalizedAtJsonSql},
              'stockEntryDate', page_rows."stockEntryDate",
              'locationName', page_rows."locationName",
              'workerId', fb.finalized_by,
              'workerName', page_rows."workerName",
              'productName', page_rows."productName",
              'articleCode', page_rows."articleCode"
            ) ORDER BY ${effectiveFinalizedAtSql} ASC) AS bales`;

        // Group the full filtered period for exact totals, but defer expensive timestamp
        // lookups and per-bale JSON construction until after the page limit. Integer
        // IDs retain the precise membership of each group, including nullable keys.
        const query = `
          WITH grouped AS (
            SELECT
              ${productionDate}::text AS "stockEntryDate",
              fb.erp_location_id AS "erpLocationId",
              COALESCE(l.name, 'Unknown') AS "locationName",
              fb.finalized_by AS "workerId",
              COALESCE(fw.full_name, fb.worker_name) AS "workerName",
              fb.product_id AS "productId",
              COALESCE(fbp.name, fb.product_name, fb.article_code, 'Unknown') AS "productName",
              COALESCE(fbp.article_code, fb.article_code) AS "articleCode",
              COUNT(*)::int AS "baleCount",
              ROUND(SUM(CAST(fb.weight_kg AS numeric)), 3)::text AS "totalWeight",
              ROUND(AVG(CAST(fb.weight_kg AS numeric)), 3)::text AS "avgWeight",
              ARRAY_AGG(fb.id) AS bale_ids
            FROM factory_bales fb
            LEFT JOIN factory_workers fw ON fb.finalized_by = fw.id AND fw.company_id = ${companyParam}
            LEFT JOIN factory_bale_products fbp ON fb.product_id = fbp.id AND fbp.company_id = ${companyParam}
            LEFT JOIN locations l ON fb.erp_location_id = l.id AND l.company_id = ${companyParam}
            WHERE ${conditions.join(" AND ")}
            GROUP BY
              ${productionDate},
              fb.erp_location_id,
              l.name,
              fb.finalized_by,
              COALESCE(fw.full_name, fb.worker_name),
              fb.product_id,
              COALESCE(fbp.name, fb.product_name, fb.article_code, 'Unknown'),
              COALESCE(fbp.article_code, fb.article_code)
          ),
          metadata AS (
            SELECT
              COUNT(*)::int AS total,
              COALESCE(SUM("baleCount"), 0)::int AS "totalBales",
              COALESCE(SUM(("totalWeight")::numeric), 0)::float AS "totalWeight"
            FROM grouped
          ),
          page_rows AS (
            SELECT *
            FROM grouped
            ORDER BY ${GROUP_ORDER_SQL}
            LIMIT ${limitParam} OFFSET ${offsetParam}
          )
          SELECT
            metadata.total,
            metadata."totalBales",
            metadata."totalWeight",
            COALESCE(
              (
                SELECT JSONB_AGG(
                  (TO_JSONB(page_rows) - 'bale_ids') || TO_JSONB(details)
                  ORDER BY ${GROUP_ORDER_SQL}
                )
                FROM page_rows
                CROSS JOIN LATERAL (
                  SELECT
                    (MIN(${effectiveFinalizedAtSql}) AT TIME ZONE 'UTC') AS "firstFinalizedAt",
                    (MAX(${effectiveFinalizedAtSql}) AT TIME ZONE 'UTC') AS "lastFinalizedAt",
                    ${balesProjection}
                  FROM factory_bales fb
                  WHERE fb.company_id = ${companyParam}
                    AND fb.id = ANY(page_rows.bale_ids)
                ) details
              ),
              '[]'::jsonb
            ) AS items
          FROM metadata
        `;

        const result = await pool.query(query, values);
        return sendHistoryPage(res, result.rows[0], { page, limit, header: header.active });
      } catch (error: unknown) {
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
