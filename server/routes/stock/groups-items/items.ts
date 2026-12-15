import { isStockItemHeaderField, parseStockItemHeaders } from "@shared/stockItemHeaderFilters";
import {
  stockItemHeaderConditions,
  stockItemHeaderOrder,
  stockItemHeaderValues,
} from "../../../services/inventory/stockItemHeaderQuery";
/**
 * stockGroupsItemsRoutes: StockItem endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { isPhase9LanPrimary } from "../../../edge/posOutbox";
import { capturePhase9StockItemCreateTx, nextPhase9LanStockItemIdTx } from "../../../edge/stockOutbox";
import { stockItemCreateEvidence } from "../../../services/inventory/stockItemLifecycleCapture";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { masterDataDbErrorResponse } from "../../../lib/masterDataDbError";
import { requireAuth, requireNonPOS } from "../../../auth";
import { logAudit } from "../../helpers/_helpers";
import { stockItems, insertStockItemSchema } from "@shared/schema";
import { asc, eq, and, or, sql, isNull, ilike, type SQL } from "drizzle-orm";
import {
  LIST_PAGE_DEFAULT_LIMIT,
  parseListPagination,
  sendLegacyListPage,
  sendStructuredListPage,
  wantsListPagination,
} from "../../../lib/sqlListPage";
import { toMoney } from "../../../lib/money";
import {
  finishStockItemEditCaptureTx,
  stockItemEditRecorder,
  updateStockItemFieldsTx,
} from "../../../services/inventory/stockItemEditCapture";
import { requireCreateOnlyVerifiedCreate } from "../../../services/security/createOnlyVerifiedCreates";
import { validateRequest } from "../../../lib/validateRequest";
import { updateNamesByCodeInput, createStockItemInput } from "./itemsHelpers";
import { getSessionUserId } from "../../../lib/requestContext";

/**
 * No page param: read the page in SQL. A legacy caller (no pagination
 * parameter) gets the first rows by name as a flat array, as the runtime
 * pagination bridge used to cut it, with X-Has-More saying whether rows
 * were left out; limit/offset/pageSize/pagination=1 get a structured page.
 */
async function sendUnpagedStockItems(req: Request, res: Response, companyId: number) {
  const where = and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt));
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(stockItems)
    .where(where);
  const byName = [asc(stockItems.name), asc(stockItems.id)];
  if (wantsListPagination(req.query)) {
    const list = parseListPagination(req.query);
    const items = await db
      .select()
      .from(stockItems)
      .where(where)
      .orderBy(...byName)
      .limit(list.limit)
      .offset(list.offset);
    return sendStructuredListPage(res, items, { total, ...list });
  }
  const items = await db
    .select()
    .from(stockItems)
    .where(where)
    .orderBy(...byName)
    .limit(LIST_PAGE_DEFAULT_LIMIT);
  return sendLegacyListPage(res, items, { limit: LIST_PAGE_DEFAULT_LIMIT, total });
}

/** The list filters of the paginated stock item read (company, search, group, grade, category, active). */
function stockItemListConditions(query: Request["query"], companyId: number): (SQL | undefined)[] {
  const { search, stockGroupId, active } = query;
  const conditions: (SQL | undefined)[] = [eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)];
  if (search && typeof search === "string" && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push(or(ilike(stockItems.name, q), ilike(stockItems.code, q)));
  }
  if (stockGroupId && stockGroupId !== "all") {
    conditions.push(eq(stockItems.stockGroupId, parseInt(stockGroupId as string)));
  }
  const { gradeId, categoryId } = query;
  if (gradeId === "none") {
    conditions.push(isNull(stockItems.gradeId));
  } else if (gradeId && gradeId !== "all") {
    conditions.push(eq(stockItems.gradeId, parseInt(gradeId as string)));
  }
  if (categoryId === "none") {
    conditions.push(isNull(stockItems.categoryId));
  } else if (categoryId && categoryId !== "all") {
    conditions.push(eq(stockItems.categoryId, parseInt(categoryId as string)));
  }
  if (active === "true") {
    conditions.push(eq(stockItems.active, true));
  } else if (active === "false") {
    conditions.push(eq(stockItems.active, false));
  }
  return conditions;
}

/** The distinct values of one column for the column filter (headerField / headerSearch / headerOffset). */
async function sendStockItemHeaderValues(
  req: Request,
  res: Response,
  conditions: (SQL | undefined)[],
  headers: NonNullable<ReturnType<typeof parseStockItemHeaders>>
) {
  if (!isStockItemHeaderField(req.query.headerField)) {
    return res.status(400).json({ message: "Invalid stock item column" });
  }
  const rawOffset = req.query.headerOffset ?? "0";
  const offset = typeof rawOffset === "string" && /^\d{1,6}$/.test(rawOffset) ? Number(rawOffset) : -1;
  const search = req.query.headerSearch ?? "";
  if (offset < 0 || offset > 100000 || typeof search !== "string" || search.length > 500 || search.includes("\u0000")) {
    return res.status(400).json({ message: "Invalid column value search" });
  }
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

async function listStockItems(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId || req.session.factoryCompanyId;
    if (!companyId) {
      return res.status(400).json({ message: "No company selected" });
    }

    const { page, pageSize } = req.query;

    if (!page) return await sendUnpagedStockItems(req, res, companyId);

    // Paginated path
    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const pageSizeNum = Math.min(500, Math.max(1, parseInt(pageSize as string) || 50));
    const offset = (pageNum - 1) * pageSizeNum;

    const conditions = stockItemListConditions(req.query, companyId);
    const headers = parseStockItemHeaders(req.query.headerFilters);
    if (!headers) return res.status(400).json({ message: "Invalid stock item column filters" });
    if (req.query.headerField !== undefined) return await sendStockItemHeaderValues(req, res, conditions, headers);

    const where = and(...conditions, ...stockItemHeaderConditions(headers));

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(stockItems)
      .where(where);

    const data = await db
      .select()
      .from(stockItems)
      .where(where)
      .orderBy(...stockItemHeaderOrder(headers))
      .limit(pageSizeNum)
      .offset(offset);

    return res.json({
      data,
      page: pageNum,
      pageSize: pageSizeNum,
      total,
      totalPages: Math.ceil(total / pageSizeNum),
    });
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

async function updateStockItemNamesByCode(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });

    const inputRows = req.body?.rows as Array<{ code?: unknown; newName?: unknown }> | undefined;
    if (!Array.isArray(inputRows) || inputRows.length === 0) {
      return res.status(400).json({ message: "rows must be a non-empty array" });
    }
    if (inputRows.length > 5000) {
      return res.status(400).json({ message: "A maximum of 5,000 rows can be updated at once" });
    }

    const rows = inputRows.map((row, index) => ({
      row: index + 1,
      code: String(row?.code ?? "").trim(),
      newName: String(row?.newName ?? "").trim(),
    }));
    const invalidRows = rows.filter((row) => !row.code || !row.newName || row.newName.length > 500);
    if (invalidRows.length > 0) {
      return res.status(400).json({
        message: "Every row requires a code and a new name of 500 characters or fewer",
        invalidRows: invalidRows.map((row) => row.row),
      });
    }

    const seen = new Set<string>();
    const duplicateCodes = new Set<string>();
    for (const row of rows) {
      const key = row.code.toLowerCase();
      if (seen.has(key)) duplicateCodes.add(row.code);
      seen.add(key);
    }
    if (duplicateCodes.size > 0) {
      return res.status(400).json({
        message: "Duplicate item codes were found in the upload",
        duplicateCodes: Array.from(duplicateCodes),
      });
    }

    const existingItems = await db
      .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name })
      .from(stockItems)
      .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)));
    const itemByCode = new Map(existingItems.map((item) => [item.code.trim().toLowerCase(), item]));

    const notFoundCodes: string[] = [];
    const changed: Array<{ id: number; code: string; oldName: string; newName: string }> = [];
    let unchanged = 0;

    const recorder = stockItemEditRecorder("POST /api/stock-items/update-names-by-code");
    await db.transaction(async (tx) => {
      for (const row of rows) {
        const item = itemByCode.get(row.code.toLowerCase());
        if (!item) {
          notFoundCodes.push(row.code);
          continue;
        }
        if (item.name === row.newName) {
          unchanged++;
          continue;
        }

        if (recorder.active) {
          // Factory LAN server: recorded for the cloud (owner decision 2026-11-02).
          await updateStockItemFieldsTx(tx, recorder, item.id, { name: row.newName });
        } else {
          await tx
            .update(stockItems)
            .set({ name: row.newName })
            .where(and(eq(stockItems.id, item.id), eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)));
        }
        changed.push({ id: item.id, code: item.code, oldName: item.name, newName: row.newName });
        // Phase 21 (B): each rename's audit row commits with the renames.
        await logAudit(
          {
            userId: getSessionUserId(req),
            username: req.session.username || "unknown",
            companyId,
            action: "update",
            tableName: "stock_items",
            recordId: item.id,
            recordIdentifier: `${item.code} - ${row.newName}`,
            changes: { name: { old: item.name, new: row.newName } },
          },
          tx
        );
      }
      await finishStockItemEditCaptureTx(tx, req, recorder);
    });

    return res.json({
      message: `Name update complete: ${changed.length} updated, ${unchanged} unchanged, ${notFoundCodes.length} code(s) not found`,
      updated: changed.length,
      unchanged,
      notFound: notFoundCodes.length,
      notFoundCodes,
    });
  } catch (error: unknown) {
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

async function createStockItem(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) {
      return res.status(400).json({ message: "No company selected" });
    }

    // Inject companyId before schema validation
    const dataWithCompany = {
      ...req.body,
      companyId,
    };

    const parsed = insertStockItemSchema.parse(dataWithCompany);

    // Require a valid stock group (no null/uncategorized)
    if (!parsed.stockGroupId) {
      return res.status(400).json({ message: "Stock Group is required. Please select a valid stock group." });
    }

    // Check for duplicate code within the same company
    const existing = await storage.getStockItemByCode(parsed.code, companyId);
    if (existing) {
      return res.status(400).json({ message: "Stock item code already exists in this company" });
    }

    // Calculate opening value if qty and rate provided
    if (parsed.openingQty && parsed.openingRate) {
      const qty = toMoney(parsed.openingQty).toNumber();
      const rate = toMoney(parsed.openingRate).toNumber();
      parsed.openingValue = (qty * rate).toFixed(2);
    }

    // Plan batch 2: on the factory LAN server during an outage the item takes
    // its id from the reserved LAN range and is recorded for the cloud.
    const lanCapture = isPhase9LanPrimary();
    // Phase 21 (B): the write and its audit commit together.
    const item = await db.transaction(async (tx) => {
      const written = lanCapture
        ? (
            await tx
              .insert(stockItems)
              .values({ ...parsed, id: await nextPhase9LanStockItemIdTx(tx) })
              .returning()
          )[0]
        : await storage.createStockItem(parsed, tx);
      if (lanCapture) await capturePhase9StockItemCreateTx(tx, stockItemCreateEvidence(req, written));
      await logAudit(
        {
          userId: getSessionUserId(req),
          username: req.session.username || "unknown",
          companyId,
          action: "create",
          tableName: "stock_items",
          recordId: written.id,
          recordIdentifier: written.name,
          changes: {
            name: { new: written.name },
            code: { new: written.code },
            uom: { new: written.uom },
            sellingPrice: { new: written.sellingPrice || "0" },
            openingQty: { new: written.openingQty || "0" },
            openingRate: { new: written.openingRate || "0" },
          },
        },
        tx
      );
      return written;
    });
    res.status(201).json(item);
  } catch (error: unknown) {
    const dbError = masterDataDbErrorResponse(error, "stock-item", req.session.currentCompanyId);
    if (dbError) return res.status(dbError.status).json(dbError.body);
    res.status(400).json({ message: getErrorMessage(error) });
  }
}

export function registerStockItemRoutes(app: Express) {
  // Stock Items
  app.get("/api/stock-items", requireAuth, (req: Request, res: Response) => listStockItems(req, res));

  // Bulk rename existing stock items by primary code. Intentionally name-only:
  // inventory, costs, prices, barcodes, groups, grades and categories are untouched.
  // prettier-ignore
  app.post("/api/stock-items/update-names-by-code", requireAuth, requireNonPOS, validateRequest(updateNamesByCodeInput), (req: Request, res: Response) => updateStockItemNamesByCode(req, res));

  // Create Only may add a new stock item without opening stock (createOnlyVerifiedCreates.ts).
  const createOnlyStockItem = requireCreateOnlyVerifiedCreate("stockItems");
  // prettier-ignore
  app.post("/api/stock-items", requireAuth, requireNonPOS, createOnlyStockItem, validateRequest(createStockItemInput), (req: Request, res: Response) => createStockItem(req, res));
}
