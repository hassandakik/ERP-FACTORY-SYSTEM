import { sendWorkbook } from "../../../excelHelper";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
/**
 * factoryStockRoutes: FactoryLocationInventoryExport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { requireAuth } from "../../../auth";
import { loadLocationInventoryExportBales } from "./loadLocationInventoryExportBales";
import { addBaleDetailSheet, addGarbageDetailSheet } from "./locationInventoryDetailSheets";
import { buildLocationInventoryExportWorkbook } from "./buildLocationInventoryExportWorkbook";
import { appendIndependentInventoryExport } from "./appendIndependentInventoryExport";

export function registerFactoryLocationInventoryExportRoutes(app: Express) {
  // Export ALL locations inventory to Excel — summary + bale detail, wipers/garbage on own sheet
  app.get("/api/factory/location-inventory/export/all", requireAuth, (req: Request, res: Response) =>
    exportAllLocationInventory(req, res)
  );
}

async function exportAllLocationInventory(req: Request, res: Response) {
  try {
    const locationInventoryExportBales = await loadLocationInventoryExportBales(req, res);
    if (locationInventoryExportBales.done) return locationInventoryExportBales.value;
    const { companyId, includeCost, bales } = locationInventoryExportBales;

    const locationInventoryExportWorkbook = await buildLocationInventoryExportWorkbook({
      bales,
      companyId,
      includeCost,
      bookView: req.query.view === "book",
    });
    const sheets = {
      bales,
      includeCost,
      showStatus: req.query.view === "book",
      layout: locationInventoryExportWorkbook,
    };
    const { workbook } = locationInventoryExportWorkbook;
    addBaleDetailSheet(sheets);
    addGarbageDetailSheet(sheets);

    const dateStr = getClientDate(req);
    // Build buffer BEFORE setting headers so ExcelJS errors can still return a clean JSON 500.
    const independentSheets =
      req.query.view === "book"
        ? []
        : await appendIndependentInventoryExport(
            workbook,
            req,
            companyId,
            undefined,
            req.query.includeSellPrice !== "0"
          );
    styleFactoryOperationalWorkbook(workbook, [
      ...independentSheets,
      { name: "Stock Summary", headerRow: 1 },
      { name: "Wipers & Garbage", headerRow: 1 },
      { name: "Bale Details", headerRow: 1 },
      { name: "Garbage & Wiper Details", headerRow: 1 },
    ]);
    await sendWorkbook(res, workbook, `inventory_all_locations_${dateStr}.xlsx`);
  } catch (error: unknown) {
    logger.error("Error exporting all-locations inventory Excel:", { error: error });
    if (!res.headersSent) res.status(500).json({ message: getErrorMessage(error) });
  }
}
