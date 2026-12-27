/**
 * Bulk tracking imports for Supplier Partner containers.
 * Parses the same ERP GIT Excel template and edits only logistics metadata.
 * No SP invoice, stock, voucher or financial lifecycle data is written here.
 */
import type { Express } from "express";
import { HttpError } from "../../lib/httpError";
import { readUploadedWorkbook, sheetRowsAsObjects } from "../../lib/uploadedWorkbook";
import { db } from "../../db";

import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { requireSpCompany } from "../sp/spHelpers";

import { logger } from "../../lib/logger";
import { gitUpload } from "./_helpers";
import { deleteImportUndoTx, lockImportUndoTx, lockTrackingImportsTx } from "../../services/importUndoSnapshots";
import { revertSpTrackingRow } from "../../services/spTrackingImportRows";

import { sendHttpError } from "../../lib/httpHandlers";
import { spImportExcelInput, spImportUndoInput } from "../../services/git/spTrackingImportRows";
import { importTrackedContainers } from "../../services/git/importTrackedContainers";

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
        return res.json(await importTrackedContainers({ companyId, source }));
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
