// Extracted from ./registerFactoryStockAllocationV5PaginationRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { parseListPagination } from "../../../lib/listPagination";
import type { Request, Response } from "express";
import { getAuthoritativeAvailableStockSnapshot } from "../../../services/factory/authoritativeAvailableStock";
import { buildArticleCodeStockCountRecord } from "../../../services/factory/authoritativeStockPatch";
import { PAGE_SIZES, queryText, type PageRow } from "./factoryStockAllocationV5PaginationRoutesTypes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { attachProformaDetails } from "../../../services/factory/stock-allocation-v5-pagination/factoryStockAllocationV5PaginationHelpersData";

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
