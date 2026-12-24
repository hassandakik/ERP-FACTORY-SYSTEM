import {
  applyDocumentReceipt,
  applyFreightStatus,
  readCharges,
  applyTransportFields,
  findContainerMatches,
  isInstructionRow,
  readImportRow,
  indexContainers,
} from "./gitExcelRows";
// Extracted from ./gitImportRoutes.ts to keep that module under the source-size cap.
import type { Express, NextFunction, Request, Response } from "express";
import { randomUUID } from "crypto";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { readUploadedWorkbook, sheetRowsAsObjects } from "../../lib/uploadedWorkbook";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { containers } from "../../../shared/schema";
import { eq, or, sql } from "drizzle-orm";
import { gitUpload, importUndoStore, pruneImportUndoStore } from "./_helpers";
import { STATUS_CANONICAL, toOptStr } from "./gitImportExcelParsing";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// Multipart upload of a single `file`; no form fields are read.
const importExcelInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerGitExcelImportRoutes(app: Express) {
  // ─── Excel bulk import / update ───────────────────────────────────────────

  app.post(
    "/api/git/containers/import-excel",
    requireAuth,
    requireRole("Admin", "Owner", "Developer"),
    (req: Request, res: Response, next: NextFunction) => {
      gitUpload.single("file")(req, res, (err) => {
        if (!err) return next();
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            code: "UPLOAD_FILE_TOO_LARGE",
            message: "Excel file exceeds the size limit for your role (50 MB standard; 100 MB Admin/Owner/Developer).",
          });
        }
        return res.status(400).json({ message: err.message || "Invalid file upload." });
      });
    },
    validateRequest(importExcelInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });
        const selectedCompanyId = req.session.currentCompanyId;
        if (!selectedCompanyId) {
          return sendNoCompanySelected(res);
        }

        const workbook = await readUploadedWorkbook(req.file.buffer, { cellDates: true, file: req.file });
        // Prefer a sheet named "Containers" (case-insensitive), fallback to first sheet
        const sheetName = workbook.SheetNames.find((n) => n.toLowerCase() === "containers") ?? workbook.SheetNames[0];
        const sheet = workbook.sheets.get(sheetName);
        // No range override — let sheet_to_json use the first row (the real header row) as
        // column names. The hint row (row 2) and the two example rows are caught later by
        // the knownExamples set and the "required / used to match" text check below.
        const rawRows = sheetRowsAsObjects(sheet, { defval: "" });

        // A destination edits the same physical tracking row held by the parent.
        // Only include containers with an explicitly active trade into this company.
        const allContainers = await db
          .select({ id: containers.id, containerNumber: containers.containerNumber, companyId: containers.companyId })
          .from(containers)
          .where(
            or(
              eq(containers.companyId, selectedCompanyId),
              sql`EXISTS (
              SELECT 1 FROM intercompany_trades trade
              WHERE trade.physical_container_id = ${containers.id}
                AND trade.source_company_id = ${containers.companyId}
                AND trade.destination_company_id = ${selectedCompanyId}
                AND trade.state = 'active'
            )`
            )
          );
        const byNumber = new Map<string, typeof allContainers>();
        indexContainers(allContainers, byNumber);
        let updated = 0;
        let skipped = 0;
        let notFound = 0;
        const errors: string[] = [];
        const collectUndoChanges = async () => {
          const undoChanges: Array<{ id: number; containerNumber: string; prevData: Record<string, unknown> }> = [];

          const processSpreadsheetRow = async (i: number) => {
            const raw = rawRows[i];
            // Sheet row number = 1 (header) + 1 (hint row) + i + 1 (1-based) = i + 3
            const rowNum = i + 3;

            // Build two maps from each raw column:
            //   rawMap  — raw cell value (for date/number fields that need special parsing)
            //   row     — string representation of each mapped field (for text/status fields)
            const { rawMap, ctrNum } = readImportRow(raw);

            // Skip blank rows
            if (!ctrNum) {
              skipped++;
              return;
            }

            // Skip example/hint rows: the template ships with a hint row (row 2) that
            // says "Required — used to match" and two example data rows (MSKU…/TCNU…).
            // Detect any row whose container-number cell is obviously descriptive text.
            const knownExamples = new Set(["MSKU1234567", "TCNU9876543"]);
            if (knownExamples.has(ctrNum)) {
              skipped++;
              return;
            }
            const lowerCtr = ctrNum.toLowerCase();
            const shouldSkipRow = () => isInstructionRow(lowerCtr) || lowerCtr.startsWith("e.g");
            if (shouldSkipRow()) {
              skipped++;
              return;
            }
            const matches = findContainerMatches(byNumber, ctrNum, selectedCompanyId);
            if (matches.length > 1) {
              errors.push(`Row ${rowNum}: "${ctrNum}" matches multiple containers; use a unique container number`);
              skipped++;
              return;
            }
            const match = matches[0];
            if (!match) {
              notFound++;
              errors.push(`Row ${rowNum}: "${ctrNum}" not found in system`);
              return;
            }

            const updateData: Record<string, unknown> = {};

            // ── Status (optional, case-insensitive) ─────────────────────────────
            const statusVal = toOptStr(rawMap.status);
            if (statusVal) {
              const canonical = STATUS_CANONICAL[statusVal.toLowerCase()];
              if (!canonical) {
                errors.push(
                  `Row ${rowNum} (${ctrNum}): invalid status "${statusVal}" — valid values: ${Object.values(STATUS_CANONICAL).join(", ")}`
                );
                skipped++;
                return;
              }
              updateData.status = canonical;
            }

            // ── Optional text fields: 0 / "0" treated as blank ──────────────────
            applyTransportFields(rawMap, updateData);

            const badAmount = readCharges(rawMap, updateData);
            if (badAmount) {
              errors.push(`Row ${rowNum} (${ctrNum}): ${badAmount} — use a plain number such as 1250.50`);
              skipped++;
              return;
            }

            // ── Freight status (optional) ─────────────────────────────────────────
            const freightStatus = toOptStr(rawMap.freightStatus);
            applyFreightStatus(freightStatus, updateData);

            // ── Docs Received: YES/Y/1/true → true, NO/N/0/false/blank → false ───
            const applyDocumentStatus = () => {
              if (rawMap.docReceived !== undefined) {
                const v = String(rawMap.docReceived).trim().toLowerCase();
                applyDocumentReceipt(v, updateData);
              }

              // When ETA is set via import, mark it as manual so ParcelsApp doesn't overwrite it immediately
              if (updateData.eta) updateData.etaSource = "manual";
            };
            applyDocumentStatus();

            if (Object.keys(updateData).length === 0) {
              errors.push(
                `Row ${rowNum} (${ctrNum}): no fields to update — fill in at least one column besides Container # (Status, ETA, Location, etc.)`
              );
              skipped++;
              return;
            }

            // Capture "before" snapshot for undo (only keys we're about to overwrite)
            const prevData: Record<string, unknown> = {};
            const [current] = await db.select().from(containers).where(eq(containers.id, match.id)).limit(1);
            function rememberCurrentValues() {
              if (current) {
                for (const key of Object.keys(updateData)) {
                  prevData[key] = (current as { [key: string]: unknown })[key] ?? null;
                }
              }
            }

            rememberCurrentValues();

            await db.update(containers).set(updateData).where(eq(containers.id, match.id));
            undoChanges.push({ id: match.id, containerNumber: ctrNum, prevData });
            updated++;
          };
          for (let i = 0; i < rawRows.length; i++) await processSpreadsheetRow(i);
          return undoChanges;
        };
        const undoChanges = await collectUndoChanges();

        // Store a bounded undo snapshot. The shared sweeper reclaims
        // expired snapshots even if nobody performs another import.
        const importId = randomUUID();
        pruneImportUndoStore();
        if (undoChanges.length > 0) {
          importUndoStore.set(importId, {
            companyId: selectedCompanyId,
            createdAt: Date.now(),
            changes: undoChanges,
          });
          pruneImportUndoStore();
        }

        res.json({ updated, skipped, notFound, errors, importId: undoChanges.length > 0 ? importId : null });
      } catch (err: unknown) {
        logger.error("[GIT import excel]", { error: err });
        res.status(errorStatus(err)).json({ message: getErrorMessage(err) });
      }
    }
  );
}
