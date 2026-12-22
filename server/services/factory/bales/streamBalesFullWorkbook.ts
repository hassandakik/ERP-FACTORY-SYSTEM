import type { Response } from "express";
import {
  applyFactoryOperationalPrintBrand,
  styleFactoryOperationalHeaderRow,
} from "@shared/universal-excel/factoryOperationalStyle";
import { resolveUniversalExcelAppearance } from "@shared/universal-excel/design";
import { db } from "../../../db";
import { factoryBales, locations } from "@shared/schema";
import { and, gt, inArray, type SQL } from "drizzle-orm";
import { toMoney } from "../../../lib/money";

/** Rows read per keyset batch while streaming the full bales export. */
export const BALES_EXPORT_BATCH_SIZE = 1000;

/**
 * Stream the "Bales" workbook straight to the response (system audit BP-18):
 * bales are read in id-keyset batches and each row is committed as soon as it
 * is written, so memory holds one batch rather than the whole day plus a
 * finished workbook buffer. Columns, values and header look match the old
 * in-memory export.
 */
export async function streamBalesFullWorkbook(res: Response, conditions: SQL[], showCost: boolean): Promise<void> {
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
      sheet.addRow(baleExportRow(bale, showCost, locationLabels)).commit();
    }
    if (bales.length < BALES_EXPORT_BATCH_SIZE) break;
  }

  sheet.commit();
  await workbook.commit();
}

function baleExportRow(
  bale: typeof factoryBales.$inferSelect,
  showCost: boolean,
  locationLabels: ReadonlyMap<number, string>
) {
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
  return baleRowData;
}
