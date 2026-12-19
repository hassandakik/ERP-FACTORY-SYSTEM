import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { stockItems } from "@shared/schema";
import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { stockQueryDirectoryContract } from "@shared/stockQueryDirectoryHeaders";
import {
  stockQueryDirectoryConditions,
  stockQueryDirectoryFacet,
  stockQueryDirectoryOrder,
} from "../../services/inventory/stockQueryDirectoryQuery";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";

export function parsePage(value: unknown): number {
  return Math.max(1, Number.parseInt(String(value), 10) || 1);
}

export function parsePageSize(value: unknown): number {
  return Math.min(250, Math.max(1, Number.parseInt(String(value), 10) || 100));
}

/** Higher cap used only by the combined all-locations inventory view, which must
 *  return every (stockItem × location) row in a single shot so the client-side
 *  pivot table is never truncated. */
export function parseInventoryPageSize(value: unknown): number {
  return Math.min(5000, Math.max(1, Number.parseInt(String(value), 10) || 250));
}

export function registerStockQueryDirectoryRoutes(app: Express) {
  registerOfflineStockQueryPageRoute(app);

  app.get("/api/stock-query/directory", requireAuth, requireNonPOS, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const page = parsePage(req.query.page);
      const pageSize = Math.min(100, parsePageSize(req.query.pageSize));
      const offset = (page - 1) * pageSize;
      const baseConditions: (SQL | undefined)[] = [eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)];
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search) {
        baseConditions.push(
          or(
            punctuationInsensitiveSearch(stockItems.name, search),
            punctuationInsensitiveSearch(stockItems.code, search)
          )
        );
      }
      const headers = stockQueryDirectoryContract.parse(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid Stock Query column filters" });
      if (req.query.headerField !== undefined) {
        return sendStockQueryFacet(req, res, baseConditions, headers);
      }
      const where = and(...baseConditions, ...stockQueryDirectoryConditions(headers));
      const [countRows, data] = await Promise.all([
        db
          .select({ total: sql<number>`count(*)::int` })
          .from(stockItems)
          .where(where),
        db
          .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name, active: stockItems.active })
          .from(stockItems)
          .where(where)
          .orderBy(...stockQueryDirectoryOrder(headers))
          .limit(pageSize)
          .offset(offset),
      ]);
      const total = countRows[0]?.total ?? 0;
      return res.json({ data, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

export function offlineStockItemConditions(companyId: number, query: Request["query"]) {
  const conditions: (SQL | undefined)[] = [eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)];
  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search.length > 100) return { error: "Stock Items search is too long" };
  if (search)
    conditions.push(
      or(punctuationInsensitiveSearch(stockItems.name, search), punctuationInsensitiveSearch(stockItems.code, search))
    );

  if (query.stockGroupId && query.stockGroupId !== "all") {
    if (!isExactStockFilterId(query.stockGroupId)) return { error: "Invalid stock group" };
    conditions.push(eq(stockItems.stockGroupId, Number(query.stockGroupId)));
  }
  const classificationError = addOfflineStockClassification(conditions, query);
  if (classificationError) return { error: classificationError };
  const statusError = addStockStatus(conditions, query.active);
  if (statusError) return { error: statusError };
  return { conditions };
}

function registerOfflineStockQueryPageRoute(app: Express) {
  app.get(
    "/api/offline-reports/stock-query-page",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_inventory"),
    requirePageAccess("page_stock_query"),
    async (req: Request, res: Response) => {
      try {
        const allowed = new Set(["page", "pageSize", "search", "headerFilters"]);
        if (Object.keys(req.query).some((key) => !allowed.has(key)))
          return res.status(400).json({ message: "Unsupported offline Stock Query scope" });
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const parsed = stockPageParameters(req.query);
        if ("message" in parsed) return res.status(400).json({ message: parsed.message });
        const { page, pageSize, search } = parsed;
        const headers = stockQueryDirectoryContract.parse(req.query.headerFilters);
        if (!headers) return res.status(400).json({ message: "Invalid Stock Query column filters" });
        const baseConditions: (SQL | undefined)[] = [eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)];
        if (search)
          baseConditions.push(
            or(
              punctuationInsensitiveSearch(stockItems.name, search),
              punctuationInsensitiveSearch(stockItems.code, search)
            )
          );
        const where = and(...baseConditions, ...stockQueryDirectoryConditions(headers));
        const [countRows, data] = await Promise.all([
          db
            .select({ total: sql<number>`count(*)::int` })
            .from(stockItems)
            .where(where),
          db
            .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name, active: stockItems.active })
            .from(stockItems)
            .where(where)
            .orderBy(...stockQueryDirectoryOrder(headers))
            .limit(pageSize)
            .offset((page - 1) * pageSize),
        ]);
        const total = countRows[0]?.total ?? 0;
        res.setHeader("Cache-Control", "private, no-store");
        return res.json({
          basisVersion: "offline-stock-query-page-v1",
          companyId,
          capturedAt: new Date().toISOString(),
          completePage: true,
          scope: { page, pageSize, search, headerFilters: req.query.headerFilters ?? null },
          data,
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        });
      } catch (error: unknown) {
        return res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function isExactStockFilterId(value: unknown): boolean {
  return typeof value === "string" && /^\d+$/.test(value) && Number(value) > 0;
}

function addOfflineStockClassification(conditions: (SQL | undefined)[], query: Request["query"]) {
  for (const [value, column, label] of [
    [query.gradeId, stockItems.gradeId, "grade"],
    [query.categoryId, stockItems.categoryId, "category"],
  ] as const) {
    if (value === "none") conditions.push(isNull(column));
    else if (value && value !== "all") {
      if (!isExactStockFilterId(value)) return `Invalid ${label}`;
      conditions.push(eq(column, Number(value)));
    }
  }
  return undefined;
}

async function sendStockQueryFacet(
  req: Request,
  res: Response,
  baseConditions: (SQL | undefined)[],
  headers: NonNullable<ReturnType<typeof stockQueryDirectoryContract.parse>>
) {
  if (!stockQueryDirectoryContract.isField(req.query.headerField)) {
    return res.status(400).json({ message: "Invalid Stock Query column" });
  }
  const facetOffset = columnValueOffset(req.query.headerOffset);
  const facetSearch = req.query.headerSearch ?? "";
  if (
    facetOffset < 0 ||
    facetOffset > 100000 ||
    typeof facetSearch !== "string" ||
    facetSearch.length > 500 ||
    facetSearch.includes("\u0000")
  ) {
    return res.status(400).json({ message: "Invalid column value search" });
  }
  return res.json(
    await stockQueryDirectoryFacet({
      baseConditions,
      headers,
      field: req.query.headerField,
      search: facetSearch.trim(),
      offset: facetOffset,
    })
  );
}

function addStockStatus(conditions: (SQL | undefined)[], active: unknown) {
  if (active === "true") conditions.push(eq(stockItems.active, true));
  else if (active === "false") conditions.push(eq(stockItems.active, false));
  else if (active !== undefined && active !== "all") return "Invalid active filter";
  return null;
}

function stockPageParameters(query: Request["query"]) {
  const pageRaw = query.page;
  const pageSizeRaw = query.pageSize;
  if (typeof pageRaw !== "string" || !/^[1-9]\d*$/.test(pageRaw) || Number(pageRaw) > 100_000)
    return { message: "Invalid Stock Query page" };
  if (typeof pageSizeRaw !== "string" || ![25, 50, 100].includes(Number(pageSizeRaw)))
    return { message: "Unsupported Stock Query page size" };
  const page = Number(pageRaw);
  const pageSize = Number(pageSizeRaw);
  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search.length > 100 || search.includes("\0")) return { message: "Invalid Stock Query search" };
  return { page, pageSize, search };
}

function columnValueOffset(value: unknown) {
  const rawOffset = value ?? "0";
  return typeof rawOffset === "string" && /^\d{1,6}$/.test(rawOffset) ? Number(rawOffset) : -1;
}
