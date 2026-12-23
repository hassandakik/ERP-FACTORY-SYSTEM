// Extracted from ./registerBaleBulkUpdateRoutes.ts
import { parseListPagination, wantsListPagination } from "../../../lib/listPagination";
import { normalizeSearchText } from "@shared/searchNormalization";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { baleLabelPrints, factoryBaleProducts, factoryBales, factoryMixBatches } from "@shared/schema";
import { eq, inArray, not, sql } from "drizzle-orm";
import {
  markSqlPaginated,
  sendLegacyListPage,
  sendStructuredListPage,
  SQL_LIST_PAGE,
} from "../../../lib/sqlListPage";
import {
  baleHistoryFacet,
  readBaleHistoryRows,
  parseBaleHistoryHeaders,
} from "../../../services/factory/baleHistoryHeaderRows";

export function registerBaleListRoute(app: Express) {
  app.get("/api/factory/bales", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const {
        status,
        mixBatchId,
        pressingBatchId,
        locationId,
        productId,
        limit: limitQ,
        offset: offsetQ,
        date,
        lite: liteQ,
        page: pageQ,
        search,
      } = req.query;
      const lite = liteQ === "1";

      // Default 100 rows, hard cap 250 — keeps responses under ~200 KB.
      // Use ?page=N for cursor-style pagination; ?limit overrides per-page size (capped at 250).
      const page = getPage(pageQ);
      // limit/offset/pageSize/pagination=1 without ?page= ask for a structured
      // page (the shape the runtime pagination bridge used to build from this
      // route's array); with no pagination parameter at all the caller gets the
      // legacy array and an explicit X-Has-More header.
      const list = getList(page, req);
      const { legacy, rowLimit, rowOffset } = resolveListBounds(page, list, limitQ, offsetQ);
      const headerRequest = parseBaleHistoryHeaders(req.query, page !== null);
      if (!headerRequest) return res.status(400).json({ message: "Invalid bale column filters" });

      const conditions = buildConditions(companyId, status, mixBatchId, pressingBatchId, locationId);
      if (productId) conditions.push(eq(factoryBales.productId, parseInt(productId as string)));

      applyBaleSearch(search, date, conditions);

      if (headerRequest.facet)
        return res.set("Cache-Control", "private, no-store").json(await baleHistoryFacet(conditions, headerRequest));
      const { bales, total, extra, cacheControl } = await readBaleHistoryRows(conditions, {
        header: headerRequest,
        legacy,
        limit: rowLimit,
        offset: rowOffset,
      });

      const hasMoreRows = legacy && bales.length > rowLimit;
      if (hasMoreRows) bales.length = rowLimit;

      const productIds: number[] = Array.from(
        new Set(bales.map((b) => b.productId).filter((id): id is number => id !== null))
      );
      const batchIds: number[] = Array.from(
        new Set(bales.map((b) => b.mixBatchId).filter((id): id is number => id !== null))
      );

      const products =
        productIds.length > 0
          ? lite
            ? await db
                .select({
                  id: factoryBaleProducts.id,
                  name: factoryBaleProducts.name,
                  articleCode: factoryBaleProducts.articleCode,
                })
                .from(factoryBaleProducts)
                .where(inArray(factoryBaleProducts.id, productIds))
            : await db.select().from(factoryBaleProducts).where(inArray(factoryBaleProducts.id, productIds))
          : [];
      const batches =
        batchIds.length > 0
          ? lite
            ? await db
                .select({
                  id: factoryMixBatches.id,
                  batchCode: factoryMixBatches.batchCode,
                  name: factoryMixBatches.name,
                })
                .from(factoryMixBatches)
                .where(inArray(factoryMixBatches.id, batchIds))
            : await db.select().from(factoryMixBatches).where(inArray(factoryMixBatches.id, batchIds))
          : [];

      const productMap = new Map(products.map((p) => [p.id, p]));
      const batchMap = new Map(batches.map((b) => [b.id, b]));
      const baleIds = bales.map((b) => b.id).filter(Boolean);
      const lastPrintMap = new Map<number, string>();
      // In lite mode skip the print-history lookup; in full mode guard against huge IN-clauses.
      const matchesBaleIds = () => !lite && baleIds.length > 0 && baleIds.length <= 500;
      if (matchesBaleIds()) {
        const printRows = await db
          .select({
            productionBaleId: baleLabelPrints.productionBaleId,
            lastPrintedAt: sql<string>`MAX(${baleLabelPrints.printedAt})::timestamptz`.as("last_printed_at"),
          })
          .from(baleLabelPrints)
          .where(inArray(baleLabelPrints.productionBaleId, baleIds))
          .groupBy(baleLabelPrints.productionBaleId);
        const updateLastPrintMap = () => {
          for (const row of printRows) {
            if (row.productionBaleId) lastPrintMap.set(row.productionBaleId, row.lastPrintedAt);
          }
        };
        updateLastPrintMap();
      }

      const appendBaleRows = () => {
        const results = bales.map((bale) => ({
          bale,
          product: bale.productId ? productMap.get(bale.productId) || null : null,
          mixBatch: bale.mixBatchId ? batchMap.get(bale.mixBatchId) || null : null,
          lastPrintedAt: lastPrintMap.get(bale.id) || null,
        }));

        // Paginated response when ?page= is given; legacy array shape for backward-compat callers.
        if (page !== null && total !== null) {
          const totalPages = Math.max(1, Math.ceil(total / rowLimit));
          res.set("Cache-Control", cacheControl);
          markSqlPaginated(res);
          res.json({ items: results, total, page, limit: rowLimit, totalPages, ...extra });
        } else if (list && total !== null) {
          sendStructuredListPage(res, results, { total, ...list });
        } else {
          // `results` already holds at most rowLimit rows; hasMoreRows says if more exist.
          sendLegacyListPage(res, results, { limit: rowLimit, hasMore: hasMoreRows });
        }
      };
      appendBaleRows();
    } catch (error: unknown) {
      logger.error("Error fetching factory bales:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function applyBaleSearch(
  search: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  date: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  conditions: import("drizzle-orm").SQL<unknown>[]
) {
  const normalizedSearch = typeof search === "string" ? search.trim() : "";

  // Date filter: match against stockEntryDate first (set on all stock-entry/waste-dispatch bales),
  // falling back to the date portion of createdAt for pressing-batch bales. Text/reference
  // searches intentionally span all dates so an exact bale can never be hidden by the day picker.
  if (!normalizedSearch && date && typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    conditions.push(sql`COALESCE(${factoryBales.stockEntryDate}, ${factoryBales.createdAt}::date) = ${date}::date`);
  }

  // Match both the stored bale name and the current linked catalogue name before pagination.
  if (normalizedSearch) {
    const raw = normalizedSearch;
    const q = `%${raw}%`;
    const compact = `%${normalizeSearchText(raw)}%`;
    conditions.push(
      sql`(
            ${factoryBales.baleCode} ILIKE ${q}
            OR ${factoryBales.articleCode} ILIKE ${q}
            OR ${factoryBales.productName} ILIKE ${q}
            OR ${factoryBales.referenceNumber} ILIKE ${q}
            OR EXISTS (
              SELECT 1 FROM ${factoryBaleProducts}
              WHERE ${factoryBaleProducts.id} = ${factoryBales.productId}
                AND ${factoryBaleProducts.companyId} = ${factoryBales.companyId}
                AND (
                  ${factoryBaleProducts.name} ILIKE ${q}
                  OR ${factoryBaleProducts.articleCode} ILIKE ${q}
                  OR regexp_replace(lower(coalesce(${factoryBaleProducts.name}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact}
                  OR regexp_replace(lower(coalesce(${factoryBaleProducts.articleCode}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact}
                )
            )
            OR regexp_replace(lower(coalesce(${factoryBales.baleCode}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact}
            OR regexp_replace(lower(coalesce(${factoryBales.articleCode}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact}
            OR regexp_replace(lower(coalesce(${factoryBales.productName}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact}
            OR regexp_replace(lower(coalesce(${factoryBales.referenceNumber}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact}
          )`
    );
  }
}

function resolveListBounds(
  page: number | null,
  list: { page: number; limit: number; offset: number } | null,
  limitQ: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  offsetQ: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined
) {
  const legacy = page === null && list === null;
  const rowLimit = list ? list.limit : Math.min(Number(limitQ) || 100, 250);
  const rowOffset = list ? list.offset : page !== null ? (page - 1) * rowLimit : Math.max(Number(offsetQ) || 0, 0);
  return { legacy, rowLimit, rowOffset };
}

function buildConditions(
  companyId: number,
  status: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  mixBatchId: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  pressingBatchId: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  locationId: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined
) {
  const conditions = [
    eq(factoryBales.companyId, companyId),
    // Always exclude deleted/removed bales from the history view
    not(inArray(factoryBales.status, ["DELETED", "REMOVED"])),
  ];

  if (status) conditions.push(eq(factoryBales.status, status as string));
  if (mixBatchId) conditions.push(eq(factoryBales.mixBatchId, parseInt(mixBatchId as string)));
  if (pressingBatchId) conditions.push(eq(factoryBales.pressingBatchId, parseInt(pressingBatchId as string)));
  if (locationId) conditions.push(eq(factoryBales.erpLocationId, parseInt(locationId as string)));
  return conditions;
}

function getPage(pageQ: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined) {
  return pageQ !== undefined ? Math.max(1, Number(pageQ) || 1) : null;
}

function getList(page: number | null, req: Request) {
  return page === null && wantsListPagination(req.query) ? parseListPagination(req.query, SQL_LIST_PAGE) : null;
}
