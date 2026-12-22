import type { Request } from "express";
import { parseId } from "../../../lib/parseId";
import { logger } from "../../../lib/logger";

export function buildBaleEntry(
  companyId: number,
  excelImportToday: string,
  totalBalesCreated: number,
  skippedRows: number
) {
  return {
    companyId,
    txDate: excelImportToday,
    txType: "BALE_IMPORT",
    description: `Bale Excel import: ${totalBalesCreated} bale${totalBalesCreated !== 1 ? "s" : ""} created${skippedRows > 0 ? ` (${skippedRows} rows skipped)` : ""}`,
  };
}

export function readProductionDate(row: Record<string, unknown>) {
  let prodDate: Date | null = null;
  const rawDate = readImportField(
    row,
    "PRODUCTION DATE",
    "Production Date",
    "productionDate",
    "production_date",
    "date",
    "Date"
  );
  if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
    prodDate = rawDate;
  } else if (rawDate) {
    const dateStr = String(rawDate).trim();
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) {
      prodDate = parsed;
    }
  }
  return prodDate;
}

export function readArticleCode(row: Record<string, unknown>) {
  const rawCode = readImportField(
    row,
    "ITEM BARCODE",
    "Item Barcode",
    "itemBarcode",
    "articleCode",
    "article_code",
    "ArticleCode",
    "Article Code",
    "barcode",
    "Barcode"
  );
  const articleCode = rawCode ? String(rawCode).trim().toUpperCase() : "";
  return articleCode;
}

export function logBatch(rows: Record<string, unknown>[]) {
  logger.info(`Bale import: processing ${rows.length} rows`, {
    firstRowKeys: rows.length > 0 ? Object.keys(rows[0]) : "none",
  });
}

export function readLocation(req: Request) {
  const locationId = req.body.locationId ? (parseId(req.body.locationId) ?? -1) : null;
  return locationId;
}

export const readImportField = (row: Record<string, unknown>, ...keys: string[]) => {
  const rowKeys = Object.keys(row);
  for (const k of keys) {
    const found = rowKeys.find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
    if (found && row[found] !== undefined && row[found] !== null && String(row[found]).trim() !== "") return row[found];
  }
  return undefined;
};
