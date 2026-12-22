import { projectStockItemPage } from "../../services/security/customFinancialProjection";
import { factoryBaleMirrorStockItemIds } from "../../services/accounting/perpetualInventory/factoryValuation";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { isStockItemHeaderField, parseStockItemHeaders } from "@shared/stockItemHeaderFilters";
import {
  stockItemHeaderConditions,
  stockItemHeaderOrder,
  stockItemHeaderValues,
} from "../../services/inventory/stockItemHeaderQuery";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";
import type { Express, NextFunction, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { inventory, locations, stockCategories, stockGroups, stockItems } from "@shared/schema";
import { and, asc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { stockQueryDirectoryContract } from "@shared/stockQueryDirectoryHeaders";
import {
  stockQueryDirectoryConditions,
  stockQueryDirectoryFacet,
  stockQueryDirectoryOrder,
} from "../../services/inventory/stockQueryDirectoryQuery";
import { apiError } from "@shared/i18n/serverMessages";
import { createHash } from "node:crypto";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";

function parsePage(value: unknown): number {
  return Math.max(1, Number.parseInt(String(value), 10) || 1);
}

function parsePageSize(value: unknown): number {
  return Math.min(250, Math.max(1, Number.parseInt(String(value), 10) || 100));
}

/** Higher cap used only by the combined all-locations inventory view, which must
 *  return every (stockItem × location) row in a single shot so the client-side
 *  pivot table is never truncated. */
function parseInventoryPageSize(value: unknown): number {
  return Math.min(5000, Math.max(1, Number.parseInt(String(value), 10) || 250));
}

export function registerCommonInventoryPerformanceRoutes(app: Express): void {
  registerStockQueryDirectoryRoutes(app);

  app.get("/api/stock-items", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    if (req.query.profile === "offline-pages") return readOfflineStockItemPages(req, res);
    if (!req.query.page) return next();

    try {
      const companyId = req.session.currentCompanyId || req.session.factoryCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const page = parsePage(req.query.page);
      const pageSize = parsePageSize(req.query.pageSize);
      const offset = (page - 1) * pageSize;
      const conditions = onlineStockItemConditions(companyId, req.query);

      const headers = parseStockItemHeaders(req.query.headerFilters);
      if (!headers) return res.status(400).json({ message: "Invalid stock item column filters" });
      if (req.query.headerField !== undefined) {
        return await readStockItemFacet(req, res, conditions, headers);
      }

      const where = and(...conditions, ...stockItemHeaderConditions(headers));
      const [countRows, data] = await Promise.all([
        db
          .select({ total: sql<number>`count(*)::int` })
          .from(stockItems)
          .where(where),
        db
          .select()
          .from(stockItems)
          .where(where)
          .orderBy(...stockItemHeaderOrder(headers))
          .limit(pageSize)
          .offset(offset),
      ]);
      const total = countRows[0]?.total ?? 0;

      return res.json(projectStockItemPage(req, data, page, pageSize, total));
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/inventory", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    if (!req.query.page) return next();

    try {
      // POS inventory access must stay on assigned-location routes. This
      // company-wide paginated route includes cost and is therefore blocked.
      if (hasRolePermission(req.user?.role, "pos.terminal")) return res.status(403).json(apiError("ROLE_FORBIDDEN"));

      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const page = parsePage(req.query.page);
      const pageSize = parseInventoryPageSize(req.query.pageSize);
      const offset = (page - 1) * pageSize;
      const conditions: (SQL | undefined)[] = [
        eq(inventory.companyId, companyId),
        isNull(locations.deletedAt),
        isNull(stockItems.deletedAt),
      ];

      if (req.query.locationId) {
        conditions.push(eq(inventory.locationId, Number.parseInt(String(req.query.locationId), 10)));
      }
      if (req.query.stockGroupId && req.query.stockGroupId !== "all") {
        conditions.push(eq(stockItems.stockGroupId, Number.parseInt(String(req.query.stockGroupId), 10)));
      }
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search) {
        conditions.push(
          or(
            punctuationInsensitiveSearch(stockItems.name, search),
            punctuationInsensitiveSearch(stockItems.code, search)
          )
        );
      }

      const where = and(...conditions);
      const countQuery = db
        .select({ total: sql<number>`count(*)::int` })
        .from(inventory)
        .leftJoin(stockItems, eq(inventory.stockItemId, stockItems.id))
        .innerJoin(locations, eq(inventory.locationId, locations.id))
        .where(where);
      const dataQuery = buildDataQuery(companyId, where, pageSize, offset);

      const financial = req.query.valuation === "financial";
      const [countRows, data, factoryMirrors] = await Promise.all([
        countQuery,
        dataQuery,
        financial ? factoryBaleMirrorStockItemIds(db, companyId) : undefined,
      ]);
      const total = countRows[0]?.total ?? 0;
      const rows = factoryMirrors
        ? data.map((row) => ({ ...row, excludedFromFinancialStock: factoryMirrors.has(row.stockItemId) }))
        : data;
      return res.json({ data: rows, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
    } catch (error: unknown) {
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function buildDataQuery(companyId: number, where: SQL<unknown> | undefined, pageSize: number, offset: number) {
  return db
    .select({
      inventoryId: inventory.id,
      locationId: inventory.locationId,
      locationName: locations.name,
      locationCode: locations.code,
      stockItemId: inventory.stockItemId,
      quantity: inventory.quantity,
      averageRate: inventory.averageRate,
      totalValue: inventory.totalValue,
      lastUpdated: inventory.lastUpdated,
      stockItemCode: stockItems.code,
      stockItemName: stockItems.name,
      stockItemUom: stockItems.uom,
      stockGroupId: stockItems.stockGroupId,
      stockGroupName: sql<string>`COALESCE(${stockGroups.name}, '')`,
      stockGroupCode: sql<string>`COALESCE(${stockGroups.code}, '')`,
      categoryId: stockItems.categoryId,
      categoryName: stockCategories.name,
    })
    .from(inventory)
    .leftJoin(stockItems, eq(inventory.stockItemId, stockItems.id))
    .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
    .leftJoin(
      stockCategories,
      and(eq(stockItems.categoryId, stockCategories.id), eq(stockCategories.companyId, companyId))
    )
    .innerJoin(locations, eq(inventory.locationId, locations.id))
    .where(where)
    .orderBy(asc(stockItems.code), asc(locations.name), asc(inventory.id))
    .limit(pageSize)
    .offset(offset);
}

async function readOfflineStockItemPages(req: Request, res: Response) {
  try {
    let nonPos = false;
    requireNonPOS(req, res, () => {
      nonPos = true;
    });
    if (!nonPos) return;
    const allowed = new Set([
      "profile",
      "pageSize",
      "search",
      "stockGroupId",
      "gradeId",
      "categoryId",
      "active",
      "headerFilters",
    ]);
    if (Object.keys(req.query).some((key) => !allowed.has(key)))
      return res.status(400).json({ message: "Unsupported offline Stock Items scope" });
    const companyId = req.session.currentCompanyId || req.session.factoryCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    const pageSize = Number(req.query.pageSize);
    if (![100, 250].includes(pageSize))
      return res.status(400).json({ message: "Unsupported offline Stock Items page size" });
    const filtered = offlineStockItemConditions(companyId, req.query);
    if ("error" in filtered) return res.status(400).json({ message: filtered.error });
    const { conditions } = filtered;
    const headers = parseStockItemHeaders(req.query.headerFilters);
    if (!headers) return res.status(400).json({ message: "Invalid stock item column filters" });
    const where = and(...conditions, ...stockItemHeaderConditions(headers));
    const rows = await db
      .select({
        id: stockItems.id,
        code: stockItems.code,
        name: stockItems.name,
        uom: stockItems.uom,
        active: stockItems.active,
      })
      .from(stockItems)
      .where(where)
      .orderBy(...stockItemHeaderOrder(headers))
      .limit(5_001);
    if (rows.length > 5_000)
      return res.status(413).json({ message: "Stock Items scope exceeds the offline preparation limit" });
    const capturedAt = new Date().toISOString();
    const revision = createHash("sha256").update(JSON.stringify({ companyId, capturedAt, rows })).digest("hex");
    const totalPages = Math.ceil(rows.length / pageSize);
    const pages = Array.from({ length: Math.max(1, totalPages) }, (_, index) => ({
      page: index + 1,
      pageSize,
      total: rows.length,
      totalPages,
      revision,
      data: rows.slice(index * pageSize, (index + 1) * pageSize),
    }));
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({
      basisVersion: "offline-stock-items-pages-v1",
      companyId,
      capturedAt,
      revision,
      complete: true,
      pages,
    });
  } catch (error: unknown) {
    return res.status(500).json({ message: getErrorMessage(error) });
  }
}

function registerStockQueryDirectoryRoutes(app: Express) {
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

function offlineStockItemConditions(companyId: number, query: Request["query"]) {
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
  if (query.active === "true") conditions.push(eq(stockItems.active, true));
  else if (query.active === "false") conditions.push(eq(stockItems.active, false));
  else if (query.active !== undefined && query.active !== "all") return { error: "Invalid active filter" };
  return { conditions };
}

function onlineStockItemConditions(companyId: number, query: Request["query"]) {
  const conditions: (SQL | undefined)[] = [eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)];

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    conditions.push(
      or(punctuationInsensitiveSearch(stockItems.name, search), punctuationInsensitiveSearch(stockItems.code, search))
    );
  }

  if (query.stockGroupId && query.stockGroupId !== "all") {
    conditions.push(eq(stockItems.stockGroupId, Number.parseInt(String(query.stockGroupId), 10)));
  }
  appendOnlineStockClassification(conditions, query.gradeId, stockItems.gradeId);
  appendOnlineStockClassification(conditions, query.categoryId, stockItems.categoryId);
  if (query.active === "true") conditions.push(eq(stockItems.active, true));
  else if (query.active === "false") conditions.push(eq(stockItems.active, false));
  return conditions;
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

function parseStockItemFacet(query: Request["query"]) {
  const rawOffset = query.headerOffset ?? "0";
  const offset = typeof rawOffset === "string" && /^\d{1,6}$/.test(rawOffset) ? Number(rawOffset) : -1;
  const search = query.headerSearch ?? "";
  if (offset < 0 || offset > 100000 || typeof search !== "string" || search.length > 500 || search.includes("\u0000")) {
    return null;
  }
  return { offset, search };
}

async function readStockItemFacet(
  req: Request,
  res: Response,
  conditions: (SQL | undefined)[],
  headers: NonNullable<ReturnType<typeof parseStockItemHeaders>>
) {
  if (!isStockItemHeaderField(req.query.headerField)) {
    return res.status(400).json({ message: "Invalid stock item column" });
  }
  const facet = parseStockItemFacet(req.query);
  if (!facet) return res.status(400).json({ message: "Invalid column value search" });
  const { offset, search } = facet;
  return res.json(
    await stockItemHeaderValues({
      baseConditions: conditions,
      headers,
      field: req.query.headerField,
      search: search.trim(),
      offset,
    })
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

function appendOnlineStockClassification(
  conditions: (SQL | undefined)[],
  value: Request["query"][string],
  column: typeof stockItems.gradeId | typeof stockItems.categoryId
) {
  if (value === "none") conditions.push(isNull(column));
  else if (value && value !== "all") conditions.push(eq(column, Number.parseInt(String(value), 10)));
}
