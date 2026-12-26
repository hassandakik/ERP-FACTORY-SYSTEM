/**
 * factoryBalesRoutes: BalesExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { contentDisposition } from "../../../lib/contentDisposition";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import {
  applyFactoryOperationalPrintBrand,
  styleFactoryOperationalHeaderRow,
} from "@shared/universal-excel/factoryOperationalStyle";
import { resolveUniversalExcelAppearance } from "@shared/universal-excel/design";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";

import { getUserHideAllCosts } from "../helpers/_helpers";
import { factoryBales, factorySettings } from "@shared/schema";
import { eq, and, sql, inArray, not, getTableColumns, type SQL } from "drizzle-orm";
import { plusMoney, toMoney } from "../../../lib/money";
import {
  BALES_EXPORT_BATCH_SIZE,
  streamBalesFullWorkbook,
} from "../../../services/factory/bales/streamBalesFullWorkbook";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
export { BALES_EXPORT_BATCH_SIZE } from "../../../services/factory/bales/streamBalesFullWorkbook";

export function registerBalesExportRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // 10. Factory Bales queries
  // ───────────────────────────────────────────────

  app.get("/api/factory/bales/export-full.xlsx", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const { date } = req.query;
      if (!date) return res.status(400).json({ message: "date query parameter is required (YYYY-MM-DD)" });

      const conditions = [eq(factoryBales.companyId, companyId), sql`${factoryBales.finalizedAt}::date = ${date}`];

      const [anyBale] = await db
        .select({ id: factoryBales.id })
        .from(factoryBales)
        .where(and(...conditions))
        .limit(1);
      if (!anyBale) {
        return res.status(404).json({ message: `No bales found for date ${date}` });
      }

      const [fCfgBale] = await db
        .select({ hideAvgCost: factorySettings.hideAvgCost })
        .from(factorySettings)
        .where(eq(factorySettings.companyId, companyId))
        .limit(1);
      const userHideAllCosts = await getUserHideAllCosts(req);
      const showCostBale = !fCfgBale?.hideAvgCost && !userHideAllCosts;

      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", contentDisposition(`bales_export_${date}.xlsx`));
      await streamBalesFullWorkbook(res, conditions, showCostBale);
    } catch (error: unknown) {
      logger.error("Error exporting full bales:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
      else res.destroy(error instanceof Error ? error : undefined);
    }
  });

  // GET /api/factory/bales/stock-register.xlsx — Full stock register: all bales, all statuses
  app.get("/api/factory/bales/stock-register.xlsx", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const { from, to } = req.query as { from?: string; to?: string };

      const conditions = [
        eq(factoryBales.companyId, companyId),
        not(inArray(factoryBales.status, ["DELETED", "REMOVED"])),
      ];
      if (from)
        conditions.push(
          sql`COALESCE(${factoryBales.stockEntryDate}, ${factoryBales.createdAt}::date) >= ${from}::date`
        );
      if (to)
        conditions.push(sql`COALESCE(${factoryBales.stockEntryDate}, ${factoryBales.createdAt}::date) <= ${to}::date`);

      const dateSuffix = from && to ? `_${from}_to_${to}` : `_all`;
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", contentDisposition(`stock_register${dateSuffix}.xlsx`));
      await streamStockRegisterWorkbook(res, conditions);
    } catch (error: unknown) {
      logger.error("Error exporting stock register:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
      else res.destroy(error instanceof Error ? error : undefined);
    }
  });
}

// Status → background colour map
const STOCK_REGISTER_STATUS_COLORS: Record<string, string> = {
  IN_STOCK: "FFD1FAE5",
  SOLD: "FFDBEAFE",
  FINALIZED: "FFDBEAFE",
  DISPATCHED: "FFE0E7FF",
  DELETED: "FFFEE2E2",
  REMOVED: "FFFEE2E2",
  PENDING_PRESSING: "FFFFF9C4",
};

function solidFill(argb: string) {
  return { type: "pattern", pattern: "solid", fgColor: { argb } } as const;
}

/**
 * Stream the stock register (every live bale of the company) the same way:
 * bales are read in (created_at, id) keyset batches, each "Stock Register"
 * row is committed as it is written, and the status summary is accumulated
 * on the way so the "Summary" sheet needs no second pass. The cursor keeps
 * created_at as Postgres text so microseconds survive the round trip.
 */
async function streamStockRegisterWorkbook(res: Response, conditions: SQL[]): Promise<void> {
  const fetchPage = (cursor: { cursorAt: string; id: number } | null) =>
    db
      .select({ ...getTableColumns(factoryBales), cursorAt: sql<string>`${factoryBales.createdAt}::text` })
      .from(factoryBales)
      .where(
        and(
          ...conditions,
          cursor
            ? sql`(${factoryBales.createdAt}, ${factoryBales.id}) > (${cursor.cursorAt}::timestamp, ${cursor.id})`
            : undefined
        )
      )
      .orderBy(factoryBales.createdAt, factoryBales.id)
      .limit(BALES_EXPORT_BATCH_SIZE);
  // Read the first batch before any byte is written so a query error still
  // answers with a JSON 500.
  const firstPage = await fetchPage(null);
  const ExcelJS = (await import("exceljs")).default;
  const design = resolveUniversalExcelAppearance();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true });
  workbook.creator = design.brandName;
  workbook.created = new Date();
  // ── Sheet 1: All Bales ──
  const sheet = workbook.addWorksheet("Stock Register");
  sheet.columns = [
    { header: "Reference Number", key: "referenceNumber", width: 24 },
    { header: "Article Code", key: "articleCode", width: 18 },
    { header: "Product Name", key: "productName", width: 30 },
    { header: "Category", key: "category", width: 18 },
    { header: "Bale Code", key: "baleCode", width: 18 },
    { header: "Grade", key: "grade", width: 12 },
    { header: "Weight (KG)", key: "weightKg", width: 14, style: { numFmt: "#,##0.000" } },
    { header: "Status", key: "status", width: 18 },
    { header: "Stock Entry Date", key: "stockEntryDate", width: 18 },
    { header: "Created At", key: "createdAt", width: 22 },
    { header: "Pressed At", key: "pressedAt", width: 22 },
    { header: "Finalized At", key: "finalizedAt", width: 22 },
  ];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 12 } };
  styleFactoryOperationalHeaderRow(sheet.getRow(1), design);
  applyFactoryOperationalPrintBrand(sheet, design);
  sheet.getRow(1).commit();
  const statusGroups = new Map<string, { count: number; weight: number }>();
  let baleCount = 0;
  let totalWeight = 0;
  for (let page = firstPage; page.length > 0; page = await fetchPage(page[page.length - 1])) {
    for (const bale of page) {
      const resolveStockEntryDate = () =>
        bale.stockEntryDate ? new Date(bale.stockEntryDate).toLocaleDateString() : "";
      const resolveCreatedAt = () => (bale.createdAt ? new Date(bale.createdAt).toLocaleString() : "");
      const resolvePressedAt = () => (bale.pressedAt ? new Date(bale.pressedAt).toLocaleString() : "");
      const resolveFinalizedAt = () => (bale.finalizedAt ? new Date(bale.finalizedAt).toLocaleString() : "");
      const row = sheet.addRow({
        referenceNumber: bale.referenceNumber,
        articleCode: bale.articleCode ?? "",
        productName: bale.productName ?? "",
        category: bale.category ?? "",
        baleCode: bale.baleCode ?? "",
        grade: bale.grade ?? "",
        weightKg: toMoney(bale.weightKg).toNumber(),
        status: bale.status ?? "",
        stockEntryDate: resolveStockEntryDate(),
        createdAt: resolveCreatedAt(),
        pressedAt: resolvePressedAt(),
        finalizedAt: resolveFinalizedAt(),
      });
      const resolveStockRegisterColorsBale = () => STOCK_REGISTER_STATUS_COLORS[bale.status ?? ""] ?? "FFFFFFFF";
      const fill = solidFill(resolveStockRegisterColorsBale());
      row.eachCell((cell) => {
        cell.fill = fill;
      });
      row.commit();
      const key = bale.status ?? "UNKNOWN";
      const group = statusGroups.get(key) ?? { count: 0, weight: 0 };
      group.count++;
      group.weight = plusMoney(group.weight, bale.weightKg);
      statusGroups.set(key, group);
      baleCount++;
      totalWeight = plusMoney(totalWeight, bale.weightKg);
    }
    if (page.length < BALES_EXPORT_BATCH_SIZE) break;
  }
  sheet.commit();
  // ── Sheet 2: Summary by Status ──
  const summarySheet = workbook.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Status", key: "status", width: 22 },
    { header: "Bale Count", key: "count", width: 14 },
    { header: "Total Weight (KG)", key: "weight", width: 20, style: { numFmt: "#,##0.000" } },
  ];
  styleFactoryOperationalHeaderRow(summarySheet.getRow(1), design);
  applyFactoryOperationalPrintBrand(summarySheet, design);
  for (const [status, g] of statusGroups) {
    const sumRow = summarySheet.addRow({ status, count: g.count, weight: g.weight });
    const fill = solidFill(STOCK_REGISTER_STATUS_COLORS[status] ?? "FFFFFFFF");
    sumRow.eachCell((cell) => {
      cell.fill = fill;
    });
  }
  const totalRow = summarySheet.addRow({ status: "TOTAL", count: baleCount, weight: totalWeight });
  totalRow.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = solidFill("FFE2E8F0");
  });
  summarySheet.commit();
  await workbook.commit();
}
