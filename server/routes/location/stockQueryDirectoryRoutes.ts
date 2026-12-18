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
export function registerStockQueryDirectoryRoutes(app: Express): void {
  registerOfflineStockQuery(app);
  registerDirectorySearch(app);
}
function registerOfflineStockQuery(app: Express) {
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
        const pageRaw = req.query.page;
        const pageSizeRaw = req.query.pageSize;
        if (typeof pageRaw !== "string" || !/^[1-9]\d*$/.test(pageRaw) || Number(pageRaw) > 100_000)
          return res.status(400).json({ message: "Invalid Stock Query page" });
        if (typeof pageSizeRaw !== "string" || ![25, 50, 100].includes(Number(pageSizeRaw)))
          return res.status(400).json({ message: "Unsupported Stock Query page size" });
        const page = Number(pageRaw);
        const pageSize = Number(pageSizeRaw);
        const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
        if (search.length > 100 || search.includes("\0"))
          return res.status(400).json({ message: "Invalid Stock Query search" });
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
function registerDirectorySearch(app: Express) {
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
        if (!stockQueryDirectoryContract.isField(req.query.headerField)) {
          return res.status(400).json({ message: "Invalid Stock Query column" });
        }
        const rawOffset = req.query.headerOffset ?? "0";
        const facetOffset = typeof rawOffset === "string" && /^\d{1,6}$/.test(rawOffset) ? Number(rawOffset) : -1;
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
