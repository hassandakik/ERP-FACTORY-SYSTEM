import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import { wantsListPagination } from "../../lib/listPagination";
import { normalizeSearchText } from "@shared/searchNormalization";
import type { Express, NextFunction, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { pool } from "../../db";
import { baleDateEditSql } from "../../services/factory/bales/managerBaleDate";
import { productionBaleDateSql, productionBaleEligibleSql } from "../../services/factory/productionBaleScope";
import {
  hasStockEntryHistoryHeaderParams,
  parseStockEntryHistoryHeaders,
  readStockEntryHistoryFacet,
  stockEntryHistoryHeaderWhere,
} from "../../services/factory/stockEntryHistoryHeaderSql";
import { GROUP_ORDER_SQL, parseGroupConditions, readHistoryRequest } from "./parseGroupConditions";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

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
      if (!wantsListPagination(req.query)) return handleLegacyHistory(req, res, next);
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const history = readHistoryRequest(req);
        const { startDate, endDate, workerIds, workerCategoryIds, productIds, locationIds } = history;
        const { categoryIds, statuses, search, includeUnassigned, lite, page, limit, offset } = history;
        const header = parseStockEntryHistoryHeaders(req.query);
        if (!header) return res.status(400).json({ message: "Invalid column filters" });

        const { values, bind } = historyParameters();
        const companyParam = bind(companyId);
        const productionDate = productionBaleDateSql("fb");
        const parsedConditions = parseGroupConditions(req.query, bind);
        if (!parsedConditions) return res.status(400).json({ message: "Invalid history group labels" });
        const conditions = parsedConditions;
        conditions.push(`fb.company_id = ${companyParam}`, `${productionDate} IS NOT NULL`);
        // Exact/reference searches are global across production dates. A selected
        // day must not make a valid bale disappear from Stock Entry History.
        if (useProductionDates(req, search)) {
          conditions.push(
            `${productionDate} >= ${bind(startDate)}::date`,
            `${productionDate} <= ${bind(endDate)}::date`
          );
        }

        if (requiresEligibleBale(history.isPrivileged, search)) conditions.push(productionBaleEligibleSql("fb"));
        if (workerIds.length > 0) {
          const placeholders = workerIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.finalized_by IN (${placeholders})`);
        }

        filterWorkerCategories();
        if (productIds.length > 0) {
          const placeholders = productIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.product_id IN (${placeholders})`);
        }
        if (locationIds.length > 0) {
          const placeholders = locationIds.map((id) => bind(id)).join(", ");
          conditions.push(`fb.erp_location_id IN (${placeholders})`);
        }

        filterCategories();
        if (statuses.length > 0) {
          const placeholders = statuses.map((status) => bind(status)).join(", ");
          conditions.push(`fb.status IN (${placeholders})`);
        }

        filterSearchText(search, bind, conditions);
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
        const editable = await baleDateEditSql(req, companyId);
        const balesProjection = lite
          ? `'[]'::jsonb AS bales`
          : `JSONB_AGG(JSONB_BUILD_OBJECT(
              'id', fb.id,
              'canEditDate', ${editable},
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
                    BOOL_AND(${editable}) AS "canEditDate",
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

        function filterCategories() {
          if (categoryIds.length === 1) {
            conditions.push(`fbp.category_id = ${bind(categoryIds[0])}`);
          } else if (categoryIds.length > 1) {
            const placeholders = categoryIds.map((id) => bind(id)).join(", ");
            conditions.push(`fbp.category_id IN (${placeholders})`);
          }
        }

        function filterWorkerCategories() {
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
        }
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );
}

function handleLegacyHistory(req: Request, res: Response, next: NextFunction) {
  // Column rules exist only for the paged list; the legacy array would ignore them.
  if (hasStockEntryHistoryHeaderParams(req.query))
    return res.status(400).json({ message: "Column filters need a paged request" });
  return next();
}

function useProductionDates(req: Request, search: string) {
  return !search || req.query.scopeDate === "1";
}
function requiresEligibleBale(privileged: boolean, search: string) {
  return !(privileged && search);
}

function filterSearchText(search: string, bind: (value: unknown) => string, conditions: string[]) {
  if (search) {
    const rawParam = bind(`%${search.toLowerCase()}%`);
    const compactParam = bind(`%${normalizeSearchText(search)}%`);
    conditions.push(`(
            LOWER(fb.reference_number) LIKE ${rawParam}
            OR regexp_replace(lower(COALESCE(fb.reference_number, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
          )`);
  }
}

function historyParameters() {
  const values: unknown[] = [];
  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };

  return { values, bind };
}
