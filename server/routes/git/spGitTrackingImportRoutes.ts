/**
 * Bulk tracking imports for Supplier Partner containers.
 * Parses the same ERP GIT Excel template and edits only logistics metadata.
 * No SP invoice, stock, voucher or financial lifecycle data is written here.
 */
import type { Express } from "express";
import { HttpError } from "../../lib/httpError";
import { excelSerialDateParts, readUploadedWorkbook, sheetRowsAsObjects } from "../../lib/uploadedWorkbook";
import { db } from "../../db";
import { sql } from "drizzle-orm";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { requireSpCompany } from "../sp/spHelpers";
import { resultRows } from "../../lib/queryResult";
import { logger } from "../../lib/logger";
import { SP_GIT_STATUSES } from "../../lib/spGitTracking";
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

const aliases: Record<string, keyof typeof SP_IMPORT_COLUMNS | "containerNumber"> = {
  container: "containerNumber",
  containerno: "containerNumber",
  containernumber: "containerNumber",
  status: "status",
  platetruckno: "numberPlate",
  platetruck: "numberPlate",
  numberplate: "numberPlate",
  trucknumber: "numberPlate",
  eta: "eta",
  etayyyymmdd: "eta",
  neweta: "eta",
  borderdate: "borderDate",
  borderdateyyyymmdd: "borderDate",
  transporter: "transporter",
  location: "trackingLocation",
  trackinglocation: "trackingLocation",
  agent: "agent",
  dutyfee: "dutyFee",
  transportfee: "transportFee",
  docsreceived: "docReceived",
  docreceived: "docReceived",
  docssentdate: "docsSentDate",
  docssentdateyyyymmdd: "docsSentDate",
  trackinglink: "trackingLink",
  trackingdescription: "trackingDescription",
  description: "trackingDescription",
  freightstatus: "freightStatus",
  shopname: "shopName",
  shop: "shopName",
  bldocs: "blDocs",
};
const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const str = (value: unknown): string =>
  value == null ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
const isoDate = (value: unknown): string | null => {
  if (value == null || value === "" || value === 0) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = str(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const serial = Number(raw);
  if (Number.isInteger(serial) && serial > 1000 && serial < 200000) {
    const parsed = excelSerialDateParts(serial);
    if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  throw new Error("Invalid date");
};

/** Open container ids keyed by their trimmed, upper-cased container number. */
function containerIdsByNumber(rows: Array<{ id: number; container_number: string | null }>): Map<string, number> {
  const mapped = new Map<string, number>();
  for (const row of rows) {
    if (row.container_number) mapped.set(row.container_number.trim().toUpperCase(), row.id);
  }
  return mapped;
}

// Multipart upload of a single `file`; no form fields are read.
const spImportExcelInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
const spImportUndoInput = {
  query: emptyQuery,
  body: z.strictObject({ importId: z.string().optional() }),
} satisfies RequestSchemas;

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

function isTemplateNumber(number: string) {
  return !number || number.includes("REQUIRED") || number === "MSKU1234567" || number === "TCNU9876543";
}
function trackingPatch(normalized: Record<string, unknown>) {
  const patch: Record<string, unknown> = {};
  for (const name of Object.keys(SP_IMPORT_COLUMNS) as Array<keyof typeof SP_IMPORT_COLUMNS>) {
    const v = normalized[name];
    if (v == null || v === "") continue;

    patch[name] = trackingValue(name, v);
  }
  return patch;
}
function trackingValue(name: keyof typeof SP_IMPORT_COLUMNS, v: unknown) {
  if (name === "eta" || name === "borderDate" || name === "docsSentDate") return isoDate(v);
  if (name === "dutyFee" || name === "transportFee") return logisticsAmount(v);
  if (name === "freightStatus") return freightStatus(v);
  if (name === "docReceived") return ["yes", "y", "true", "1"].includes(str(v).toLowerCase());
  if (name === "status") return activeStatus(v);
  return str(v);
}
function logisticsAmount(v: unknown) {
  const amt = Number(str(v).replace(/,/g, ""));
  if (!Number.isFinite(amt) || amt < 0 || amt > 1_000_000_000) throw new Error("Invalid logistics amount");
  return String(amt);
}
function freightStatus(value: unknown) {
  const canonical = ["Yes", "No", "Pending"].find((v) => v.toLowerCase() === str(value).toLowerCase());
  if (!canonical) throw new Error("Freight status must be Yes, No or Pending");
  return canonical;
}
function activeStatus(v: unknown) {
  const canonical = SP_GIT_STATUSES.find((status) => status.toLowerCase() === str(v).toLowerCase());
  if (!canonical) throw new Error("Invalid active GIT status (offload through the proper workflow)");
  return canonical;
}
