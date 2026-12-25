import { contentDisposition } from "../../../lib/contentDisposition";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { logAudit } from "../../helpers/auditHelpers";
import { errorStatus, getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { readUploadedWorkbook, sheetRowsAsObjects } from "../../../lib/uploadedWorkbook";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { eq, and, gt } from "drizzle-orm";
import { registerBaleReimportRoute } from "./registerBaleReimportRoute";
import { validateRequest } from "../../../lib/validateRequest";
import { bulkUpdateNamesInput, spreadsheetUpload } from "./balesReimportRoutesUpload";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerBalesReimportRoutes(app: Express) {
  registerBaleReimportRoute(app);
  registerBaleNameBulkEditRoutes(app);
}

function registerBaleNameBulkEditRoutes(app: Express) {
  // GET /api/factory/bales/export-names.xlsx — Export all bales for bulk product-name editing
  app.get("/api/factory/bales/export-names.xlsx", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      // Read the first batch before any byte is written so a query error
      // still answers with a JSON 500.
      const firstBatch = await readBaleNameBatch(companyId, 0);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", contentDisposition(`bale_names_${companyId}.xlsx`));
      await streamBaleNamesWorkbook(res, companyId, firstBatch);
    } catch (error: unknown) {
      logger.error("Error exporting bale names:", { error: error });
      if (!res.headersSent) sendHttpError(res, error);
      else res.destroy(error instanceof Error ? error : undefined);
    }
  });

  // POST /api/factory/bales/bulk-update-names — Upload Excel and update product_name in bulk
  app.post(
    "/api/factory/bales/bulk-update-names",
    requireAuth,
    spreadsheetUpload,
    validateRequest(bulkUpdateNamesInput),
    async (req: Request, res: Response) => {
      if (!req.file) return res.status(400).json({ message: "No file uploaded" });

      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const wb = await readUploadedWorkbook(req.file.buffer, { file: req.file });
        const rows = sheetRowsAsObjects(wb.sheets.get(wb.SheetNames[0]), { defval: "" });

        let updated = 0;
        let skipped = 0;
        const errors: string[] = [];

        // Phase 21 (B): the renames and their audit row commit together.
        await db.transaction(async (tx) => {
          for (const row of rows) {
            const id = readImportedBaleId(row);
            const productName = String(row["Product Name"] ?? row["productName"] ?? "").trim();

            if (!id || isNaN(id)) {
              skipped++;
              continue;
            }
            if (!productName) {
              skipped++;
              continue;
            }

            const [bale] = await tx
              .select()
              .from(factoryBales)
              .where(and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId)));

            if (!bale) {
              errors.push(`Bale ID ${id} not found`);
              skipped++;
              continue;
            }

            if (bale.productId) {
              await tx
                .update(factoryBaleProducts)
                .set({ name: productName, updatedAt: new Date() })
                .where(and(eq(factoryBaleProducts.id, bale.productId), eq(factoryBaleProducts.companyId, companyId)));
            }

            await tx.update(factoryBales).set({ productName, updatedAt: new Date() }).where(eq(factoryBales.id, id));

            updated++;
          }

          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: "update",
              tableName: "factory_bales",
              recordId: null,
              recordIdentifier: `bulk-rename: ${updated} bale(s) updated, ${skipped} skipped`,
              changes: null,
            },
            tx
          );
        });

        res.json({ updated, skipped, errors });
      } catch (error: unknown) {
        logger.error("Error bulk-updating bale names:", { error: error });
        res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
      }
    }
  );
}

/** Rows read per id-keyset batch while streaming the bale names workbook. */
const BALE_NAMES_BATCH_SIZE = 1000;

function readBaleNameBatch(companyId: number, afterId: number) {
  return db
    .select({
      id: factoryBales.id,
      baleCode: factoryBales.baleCode,
      referenceNumber: factoryBales.referenceNumber,
      category: factoryBales.category,
      grade: factoryBales.grade,
      productName: factoryBales.productName,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), gt(factoryBales.id, afterId)))
    .orderBy(factoryBales.id)
    .limit(BALE_NAMES_BATCH_SIZE);
}

/**
 * Stream every bale of the company for bulk name editing (system audit
 * BP-18): id-keyset batches, each row committed as it is written through
 * ExcelJS's WorkbookWriter. Columns, fills and sheet protection match the
 * old in-memory workbook.
 */
async function streamBaleNamesWorkbook(
  res: Response,
  companyId: number,
  firstBatch: Awaited<ReturnType<typeof readBaleNameBatch>>
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true });
  const sheet = workbook.addWorksheet("Bales");

  sheet.columns = [
    { header: "ID (do not edit)", key: "id", width: 18 },
    { header: "Bale Code", key: "baleCode", width: 18 },
    { header: "Reference Number", key: "referenceNumber", width: 22 },
    { header: "Category", key: "category", width: 16 },
    { header: "Grade", key: "grade", width: 12 },
    { header: "Product Name", key: "productName", width: 30 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF374151" } };
  });
  headerRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF6B7280" } };
  headerRow.commit();

  let bales = firstBatch;
  while (bales.length > 0) {
    for (const bale of bales) {
      const row = sheet.addRow({
        id: bale.id,
        baleCode: bale.baleCode,
        referenceNumber: bale.referenceNumber,
        category: bale.category ?? "",
        grade: bale.grade ?? "",
        productName: bale.productName ?? "",
      });
      const idCell = row.getCell("id");
      idCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
      idCell.font = { color: { argb: "FF6B7280" } };
      row.commit();
    }
    bales = bales.length < BALE_NAMES_BATCH_SIZE ? [] : await readBaleNameBatch(companyId, bales[bales.length - 1].id);
  }

  await sheet.protect("", { selectLockedCells: true, selectUnlockedCells: true });
  sheet.commit();
  await workbook.commit();
}

function readImportedBaleId(row: Record<string, unknown>) {
  return parseInt(String(row["ID (do not edit)"] ?? row["id"] ?? row["ID"] ?? ""), 10);
}
