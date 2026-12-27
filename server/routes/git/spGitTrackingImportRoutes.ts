/**
 * Bulk tracking imports for Supplier Partner containers.
 * Parses the same ERP GIT Excel template and edits only logistics metadata.
 * No SP invoice, stock, voucher or financial lifecycle data is written here.
 */
import type { Express } from "express";
import { HttpError } from "../../lib/httpError";
import { readUploadedWorkbook, sheetRowsAsObjects } from "../../lib/uploadedWorkbook";
import { db } from "../../db";
import { sql } from "drizzle-orm";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { requireSpCompany } from "../sp/spHelpers";
import { resultRows } from "../../lib/queryResult";
import { logger } from "../../lib/logger";
import { gitUpload } from "./_helpers";
import {
  deleteImportUndoTx,
  lockImportUndoTx,
  lockTrackingImportsTx,
  saveImportUndoTx,
} from "../../services/importUndoSnapshots";
import { SP_IMPORT_COLUMNS, applySpTrackingRow, revertSpTrackingRow } from "../../services/spTrackingImportRows";
import { updateContainerTrackingSchema, type ImportUndoChange } from "@shared/schema";
import { sendHttpError } from "../../lib/httpHandlers";
import {
  spImportExcelInput,
  containerIdsByNumber,
  aliases,
  normalizeHeader,
  str,
  isTemplateNumber,
  trackingPatch,
  spImportUndoInput,
} from "../../services/git/spTrackingImportRows";

export function registerSpGitTrackingImportRoutes(app: Express): void {
  app.post(
    "/api/git/sp-containers/import-excel",
    requireAuth,
    requireRole("Admin", "Owner", "Developer"),
    (req, res, next) => gitUpload.single("file")(req, res, next),
    validateRequest(spImportExcelInput),
    async (req, res) => {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;
      if (!req.file) return res.status(400).json({ message: "No Excel file uploaded" });
      try {
        const workbook = await readUploadedWorkbook(req.file.buffer, { cellDates: true, file: req.file });
        const resolveWorkbookSheetNamesFind = () =>
          workbook.SheetNames.find((s) => s.toLowerCase() === "containers") || workbook.SheetNames[0];
        const sheet = workbook.sheets.get(resolveWorkbookSheetNamesFind());
        if (!sheet) return res.status(400).json({ message: "No worksheet found" });
        const source = sheetRowsAsObjects(sheet, { defval: "" });
        const result = await db.execute(sql`SELECT id, container_number FROM sp_containers
          WHERE company_id = ${companyId} AND status = 'open'`);
        const mapped = containerIdsByNumber(resultRows<{ id: number; container_number: string | null }>(result));
        let updated = 0,
          skipped = 0,
          notFound = 0;
        const errors: string[] = [];
        const undoChanges: ImportUndoChange[] = [];
        const importId = await db.transaction(async (importTx) => {
          await lockTrackingImportsTx(importTx, "sp-tracking");
          for (let index = 0; index < source.length; index++) {
            const normalized: Record<string, unknown> = {};
            const processObjectentriessourceindex = () => {
              for (const [header, value] of Object.entries(source[index])) {
                const field = aliases[normalizeHeader(header)];
                if (field) normalized[field] = value;
              }
            };
            processObjectentriessourceindex();
            const number = str(normalized.containerNumber).toUpperCase();
            if (isTemplateNumber(number)) {
              skipped++;
              continue;
            }
            const id = mapped.get(number);
            if (!id) {
              notFound++;
              errors.push(`Row ${index + 2}: container ${number} not found in active Supplier Partner records`);
              continue;
            }
            try {
              const patch = trackingPatch(normalized);
              if (Object.keys(patch).length === 0) {
                skipped++;
                continue;
              }
              const validated = updateContainerTrackingSchema.safeParse(patch);
              const validateValidatedSuccess = () => {
                if (!validated.success) throw new Error("Invalid tracking data");
              };
              validateValidatedSuccess();
              const fields = Object.keys(patch) as Array<keyof typeof SP_IMPORT_COLUMNS>;
              const before = await applySpTrackingRow(importTx, companyId, id, patch, fields);
              undoChanges.push({ id, containerNumber: number, prevData: before });
              updated++;
            } catch (error) {
              skipped++;
              const resolveInstanceofMessageInvalidTracking = () =>
                error instanceof Error ? error.message : "Invalid tracking data";
              errors.push(`Row ${index + 2} (${number}): ${resolveInstanceofMessageInvalidTracking()}`);
            }
          }
          return saveImportUndoTx(importTx, companyId, "sp-tracking", undoChanges);
        });
        return res.json({ updated, skipped, notFound, errors, importId });
      } catch (error) {
        if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
        logger.error("SP tracking Excel import failed", { companyId, error });
        return sendHttpError(res, error, { message: "Unable to import Supplier Partner tracking Excel" });
      }
    }
  );

  app.post(
    "/api/git/sp-containers/import-excel/undo",
    requireAuth,
    requireRole("Admin", "Owner", "Developer"),
    validateRequest(spImportUndoInput),
    async (req, res) => {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;
      const importId = String(req.body?.importId || "");
      try {
        const reverted = await db.transaction(async (tx) => {
          await lockTrackingImportsTx(tx, "sp-tracking");
          const snapshot = await lockImportUndoTx(tx, importId, "sp-tracking");
          if (!snapshot || snapshot.companyId !== companyId) return null;
          for (const change of [...snapshot.changes].reverse()) await revertSpTrackingRow(tx, companyId, change);
          await deleteImportUndoTx(tx, importId);
          return snapshot.changes.length;
        });
        if (reverted === null) {
          return res.status(404).json({ message: "Matching Supplier Partner import undo data not found or expired" });
        }
        return res.json({ reverted });
      } catch (error) {
        logger.error("SP tracking Excel undo failed", { companyId, error });
        return sendHttpError(res, error, { message: "Unable to undo Supplier Partner tracking import" });
      }
    }
  );
}
