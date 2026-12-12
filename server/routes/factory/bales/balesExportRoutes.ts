/**
 * factoryBalesRoutes: BalesExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import {
  applyFactoryOperationalPrintBrand,
  styleFactoryOperationalHeaderRow,
} from "@shared/universal-excel/factoryOperationalStyle";
import { resolveUniversalExcelAppearance } from "@shared/universal-excel/design";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";

import { getUserHideAllCosts } from "../helpers/_helpers";
import { factoryBales, locations, factorySettings } from "@shared/schema";
import { eq, and, gt, sql, inArray, not, getTableColumns, type SQL } from "drizzle-orm";
import { plusMoney, toMoney } from "../../../lib/money";

export function registerBalesExportRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // 10. Factory Bales queries
  // ───────────────────────────────────────────────

  app.get("/api/factory/bales/export-full.xlsx", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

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
      res.setHeader("Content-Disposition", `attachment; filename="bales_export_${date}.xlsx"`);
      await streamBalesFullWorkbook(res, conditions, showCostBale);
    } catch (error: unknown) {
      logger.error("Error exporting full bales:", { error: error });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
      else res.destroy(error instanceof Error ? error : undefined);
    }
  });

  // GET /api/factory/bales/stock-register.xlsx — Full stock register: all bales, all statuses
  app.get("/api/factory/bales/stock-register.xlsx", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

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
      res.setHeader("Content-Disposition", `attachment; filename="stock_register${dateSuffix}.xlsx"`);
      await streamStockRegisterWorkbook(res, conditions);
    } catch (error: unknown) {
      logger.error("Error exporting stock register:", { error: error });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
      else res.destroy(error instanceof Error ? error : undefined);
    }
  });
}

/** Rows read per keyset batch while streaming the full bales export. */
export const BALES_EXPORT_BATCH_SIZE = 1000;

/**
 * Stream the "Bales" workbook straight to the response (system audit BP-18):
 * bales are read in id-keyset batches and each row is committed as soon as it
 * is written, so memory holds one batch rather than the whole day plus a
 * finished workbook buffer. Columns, values and header look match the old
 * in-memory export.
 */
async function streamBalesFullWorkbook(res: Response, conditions: SQL[], showCost: boolean): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const design = resolveUniversalExcelAppearance();
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true });
  workbook.creator = design.brandName;
  const sheet = workbook.addWorksheet("Bales");

  const baleCols = [
    { header: "Reference Number", key: "referenceNumber", width: 22 },
    { header: "Article Code", key: "articleCode", width: 20 },
    { header: "Product Name", key: "productName", width: 30 },
    { header: "Category", key: "category", width: 18 },
    { header: "Weight (kg)", key: "weightKg", width: 14 },
  ];
  if (showCost) {
    baleCols.push({ header: "Cost Per Kg", key: "costPerKg", width: 14 });
    baleCols.push({ header: "Total Cost", key: "totalCost", width: 14 });
  }
  baleCols.push(
    { header: "Location Code", key: "locationCode", width: 16 },
    { header: "Location ID", key: "locationId", width: 12 },
    { header: "Status", key: "status", width: 14 },
    { header: "Mix Batch ID", key: "mixBatchId", width: 14 },
    { header: "Bale Code", key: "baleCode", width: 18 },
    { header: "Grade", key: "grade", width: 12 },
    { header: "Finalized At", key: "finalizedAt", width: 22 }
  );
  sheet.columns = baleCols;
  styleFactoryOperationalHeaderRow(sheet.getRow(1), design);
  applyFactoryOperationalPrintBrand(sheet, design);
  sheet.getRow(1).commit();

  const locationLabels = new Map<number, string>();
  let lastId = 0;
  for (;;) {
    const bales = await db
      .select()
      .from(factoryBales)
      .where(and(...conditions, gt(factoryBales.id, lastId)))
      .orderBy(factoryBales.id)
      .limit(BALES_EXPORT_BATCH_SIZE);
    if (bales.length === 0) break;
    lastId = bales[bales.length - 1].id;

    const missing = [
      ...new Set(
        bales.map((b) => b.erpLocationId).filter((id): id is number => id !== null && !locationLabels.has(id))
      ),
    ];
    if (missing.length > 0) {
      const locs = await db
        .select({ id: locations.id, code: locations.code, name: locations.name })
        .from(locations)
        .where(inArray(locations.id, missing));
      for (const loc of locs) locationLabels.set(loc.id, `${loc.code} - ${loc.name}`);
    }

    for (const bale of bales) {
      const baleRowData: Record<string, string | number> = {
        referenceNumber: bale.referenceNumber,
        articleCode: bale.articleCode ?? "",
        productName: bale.productName ?? "",
        category: bale.category ?? "",
        weightKg: toMoney(bale.weightKg).toNumber(),
      };
      if (showCost) {
        baleRowData.costPerKg = toMoney(bale.costPerKg).toNumber();
        baleRowData.totalCost = toMoney(bale.totalCost).toNumber();
      }
      baleRowData.locationCode = bale.erpLocationId === null ? "" : (locationLabels.get(bale.erpLocationId) ?? "");
      baleRowData.locationId = bale.erpLocationId ?? "";
      baleRowData.status = bale.status ?? "IN_STOCK";
      baleRowData.mixBatchId = bale.mixBatchId ?? "";
      baleRowData.baleCode = bale.baleCode ?? "";
      baleRowData.grade = bale.grade ?? "";
      baleRowData.finalizedAt = bale.finalizedAt ? new Date(bale.finalizedAt).toISOString() : "";
      sheet.addRow(baleRowData).commit();
    }
    if (bales.length < BALES_EXPORT_BATCH_SIZE) break;
  }

  sheet.commit();
  await workbook.commit();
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
      const row = sheet.addRow({
        referenceNumber: bale.referenceNumber,
        articleCode: bale.articleCode ?? "",
        productName: bale.productName ?? "",
        category: bale.category ?? "",
        baleCode: bale.baleCode ?? "",
        grade: bale.grade ?? "",
        weightKg: toMoney(bale.weightKg).toNumber(),
        status: bale.status ?? "",
        stockEntryDate: bale.stockEntryDate ? new Date(bale.stockEntryDate).toLocaleDateString() : "",
        createdAt: bale.createdAt ? new Date(bale.createdAt).toLocaleString() : "",
        pressedAt: bale.pressedAt ? new Date(bale.pressedAt).toLocaleString() : "",
        finalizedAt: bale.finalizedAt ? new Date(bale.finalizedAt).toLocaleString() : "",
      });
      const fill = solidFill(STOCK_REGISTER_STATUS_COLORS[bale.status ?? ""] ?? "FFFFFFFF");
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
