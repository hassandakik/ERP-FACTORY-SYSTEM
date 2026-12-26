// Extracted from ./registerFactoryStockAllocationV5PaginationRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { parseListPagination } from "../../../lib/listPagination";
import type { Request, Response } from "express";
import { pool } from "../../../db";
import { getAuthoritativeAvailableStockSnapshot } from "../../../services/factory/authoritativeAvailableStock";
import { buildArticleCodeStockCountRecord } from "../../../services/factory/authoritativeStockPatch";
import {
  ACTIVE_ORDER_STATUSES,
  PAGE_SIZES,
  queryText,
  type PageRow,
  type ProformaDetail,
} from "./factoryStockAllocationV5PaginationRoutesTypes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

/** Company, filters and paging of one paginated stock-allocation request. */
export function stockAllocationV5RequestStep1(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const productFilter = queryText(req.query.productFilter);
  const customerFilter = queryText(req.query.customerFilter);
  const proformaFilter = queryText(req.query.proformaFilter);
  const containerFilter = queryText(req.query.containerFilter);
  const statusFilter = queryText(req.query.statusFilter).toUpperCase();
  const search = queryText(req.query.search);
  const fromDate = queryText(req.query.fromDate);
  const toDate = queryText(req.query.toDate);
  const hideZero = req.query.hideZero === "true";
  const { page, limit, offset } = parseListPagination(req.query, PAGE_SIZES);
  return {
    done: false as const,
    companyId,
    productFilter,
    customerFilter,
    proformaFilter,
    containerFilter,
    statusFilter,
    search,
    fromDate,
    toDate,
    hideZero,
    includeCurrentStock: req.query.includeCurrentStock === "1",
    page,
    limit,
    offset,
  };
}

function addOrderToProforma(detail: Record<string, unknown>, proforma: ProformaDetail) {
  const expectedQty = Number(detail.expectedQty || 0);
  const loadedQty = Number(detail.loadedQty || 0);
  proforma.containers.push({
    orderId: Number(detail.orderId),
    containerName: String(detail.containerNumber || `Order #${detail.orderId}`),
    status: String(detail.status),
    expectedQty,
    loadedQty,
    remainingQty: Math.max(expectedQty - loadedQty, 0),
  });
  proforma.totalExpected += expectedQty;
  proforma.containerCount += 1;
}

/** Adds each page article's proforma and container details (one query for the whole page). */
async function attachProformaDetails(
  pageRows: PageRow[],
  { companyId, fromDate, toDate }: { companyId: number; fromDate: string; toDate: string }
) {
  const pageCodes = pageRows.map((row) => row.articleCode);
  if (pageCodes.length > 0) {
    const detailValues: unknown[] = [companyId, pageCodes, ACTIVE_ORDER_STATUSES];
    const detailConditions = [`cp.company_id = $1`, `cp.is_active = true`];
    if (fromDate) {
      detailValues.push(fromDate);
      detailConditions.push(`cp.created_at >= $${detailValues.length}::date`);
    }
    if (toDate) {
      detailValues.push(toDate);
      detailConditions.push(`cp.created_at < ($${detailValues.length}::date + INTERVAL '1 day')`);
    }

    const detailsResult = await pool.query(
      `
          WITH active_proformas AS (
            SELECT cp.id, cp.customer_id, cp.name
            FROM customer_proformas cp
            WHERE ${detailConditions.join(" AND ")}
          ),
          active_orders AS (
            SELECT co.id,
                   co.proforma_id_used AS proforma_id,
                   co.container_number,
                   co.status,
                   co.customer_id
            FROM customer_orders co
            JOIN active_proformas ap ON ap.id = co.proforma_id_used
            WHERE co.company_id = $1
              AND co.deleted_at IS NULL
              AND co.status = ANY($3::text[])
              AND co.proforma_id_used IS NOT NULL
          ),
          loaded AS (
            SELECT cob.order_id, fb.article_code, COUNT(*)::int AS loaded_qty
            FROM customer_order_bales cob
            JOIN factory_bales fb ON fb.id = cob.bale_id
            JOIN active_orders ao ON ao.id = cob.order_id
            WHERE fb.article_code = ANY($2::text[])
            GROUP BY cob.order_id, fb.article_code
          )
          SELECT
            cpl.article_code AS "articleCode",
            ap.id AS "proformaId",
            ap.name AS "proformaName",
            ap.customer_id AS "customerId",
            COALESCE(c.legal_name, 'Customer #' || ap.customer_id::text) AS "customerName",
            cpl.quantity::int AS "lineQty",
            ao.id AS "orderId",
            ao.container_number AS "containerNumber",
            ao.status,
            COALESCE(cel.expected_qty, cpl.quantity)::int AS "expectedQty",
            COALESCE(l.loaded_qty, 0)::int AS "loadedQty"
          FROM active_proformas ap
          JOIN customer_proforma_lines cpl ON cpl.proforma_id = ap.id
          LEFT JOIN customers c ON c.id = ap.customer_id
          LEFT JOIN active_orders ao ON ao.proforma_id = ap.id
          LEFT JOIN customer_order_expected_lines cel
            ON cel.order_id = ao.id AND cel.article_code = cpl.article_code
          LEFT JOIN loaded l
            ON l.order_id = ao.id AND l.article_code = cpl.article_code
          WHERE cpl.article_code = ANY($2::text[])
          ORDER BY cpl.article_code, ap.id, ao.id
        `,
      detailValues
    );

    const pageMap = new Map(pageRows.map((row) => [row.articleCode, row]));
    const proformaMaps = new Map<string, Map<number, ProformaDetail>>();

    attachArticleDetails();

    function attachArticleDetails() {
      for (const detail of detailsResult.rows) {
        const articleCode = String(detail.articleCode);
        const target = pageMap.get(articleCode);
        if (!target) continue;

        let articleMap = proformaMaps.get(articleCode);
        if (!articleMap) {
          articleMap = new Map<number, ProformaDetail>();
          proformaMaps.set(articleCode, articleMap);
        }

        const proformaId = Number(detail.proformaId);
        let proforma = articleMap.get(proformaId);
        if (!proforma) {
          proforma = {
            proformaId,
            proformaName: String(detail.proformaName || `Proforma #${proformaId}`),
            customerId: Number(detail.customerId),
            customerName: String(detail.customerName || `Customer #${detail.customerId}`),
            lineQty: Number(detail.lineQty || 0),
            containerCount: 0,
            totalExpected: 0,
            containers: [],
          };
          articleMap.set(proformaId, proforma);
          target.proformaDetails.push(proforma);
        }

        if (detail.orderId != null) {
          addOrderToProforma(detail, proforma);
        }
      }
    }
  }
}

/** Maps the aggregate row to page rows, attaches their details and sends the page with its headers. */
export async function sendStockAllocationV5Page(
  res: Response,
  aggregate: Record<string, unknown>,
  request: {
    companyId: number;
    fromDate: string;
    toDate: string;
    page: number;
    limit: number;
    includeCurrentStock?: boolean;
  }
) {
  const { page, limit } = request;
  const pageRows: PageRow[] = (Array.isArray(aggregate.rows) ? aggregate.rows : []).map(
    (row: Record<string, unknown>) => ({
      articleCode: String(row.articleCode),
      productName: String(row.productName || row.articleCode),
      categoryName: String(row.categoryName || ""),
      stockAvailable: Number(row.stockAvailable || 0),
      totalLoaded: Number(row.totalLoaded || 0),
      expectedToLoad: Number(row.expectedToLoad || 0),
      freeToPromise: Number(row.freeToPromise || 0),
      totalKg: Number(row.totalKg || 0),
      isGarbageOrWipers: Boolean(row.isGarbageOrWipers),
      proformaDetails: [],
    })
  );

  // Proforma creation needs physical availability, independently of the
  // historical allocation balance (which already accounts for loading).
  if (request.includeCurrentStock) {
    const snapshot = await getAuthoritativeAvailableStockSnapshot(request.companyId, null);
    const counts = buildArticleCodeStockCountRecord(
      pageRows.map((row) => row.articleCode),
      snapshot
    );
    for (const row of pageRows) row.currentStock = counts[row.articleCode] ?? 0;
  }

  await attachProformaDetails(pageRows, request);

  const total = Number(aggregate.total || 0);
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const productNames = Object.fromEntries(pageRows.map((row) => [row.articleCode, row.productName]));
  const totals = {
    stockAvailable: Number(aggregate.stockAvailable || 0),
    totalLoaded: Number(aggregate.totalLoaded || 0),
    expectedToLoad: Number(aggregate.expectedToLoad || 0),
    freeToPromise: Number(aggregate.freeToPromise || 0),
    totalKg: Number(aggregate.totalKg || 0),
    shortageCount: Number(aggregate.shortageCount || 0),
  };

  res.setHeader("Cache-Control", request.includeCurrentStock ? "private, no-store" : "private, max-age=60");
  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Size", String(limit));
  res.setHeader("X-Total-Pages", String(totalPages));
  res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");

  return res.json({
    rows: pageRows,
    totals,
    productNames,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  });
}
