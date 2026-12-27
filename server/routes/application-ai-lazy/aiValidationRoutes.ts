import type { Express } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import Papa from "papaparse";
import { requireAuth } from "../../auth";
import { spreadsheetUpload } from "../helpers/_helpers";
import { readExcel, sheetToJson, createWorkbook, jsonToSheet, writeWorkbook } from "../../excelHelper";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  checkUploadedItemCodes,
  detectColumn,
  type ValidationItem,
  type SuggestedFix,
  type ValidationResult,
} from "../../services/application-ai-lazy/checkUploadedItemCodes";
import { defined } from "@shared/defined";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// ─── Types ────────────────────────────────────────────────────────────────────

// ─── File parsing ─────────────────────────────────────────────────────────────

async function parseFile(buffer: Buffer, originalName: string): Promise<Record<string, unknown>[]> {
  const ext = originalName.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "csv") {
    const text = buffer.toString("utf-8");
    const result = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h: string) => h.trim(),
    });
    return result.data;
  }
  // Excel
  const wb = await readExcel(buffer);
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  return sheetToJson(wb.Sheets[sheetName]);
}

// ─── Column detection helpers ─────────────────────────────────────────────────

const NAME_HEADERS = [
  "name",
  "item name",
  "item_name",
  "product name",
  "product_name",
  "description",
  "desc",
  "title",
  "stockitem",
  "stock item",
];

// ─── Levenshtein distance ─────────────────────────────────────────────────────

// ─── Name normalisation ───────────────────────────────────────────────────────

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\s*#\s*\d+\s*$/g, "") // trailing #1, #2
    .replace(/\s+no\.?\s*\d+\s*$/gi, "") // trailing "no 1", "no.2"
    .replace(/\s+-\s*[a-z]\s*$/gi, "") // trailing " - A", " - B"
    .replace(/\s+/g, " ")
    .trim();
}

// ─── Validation: item_code_check ──────────────────────────────────────────────

async function runItemCodeCheck(
  companyId: number,
  rows: Record<string, unknown>[],
  file1Name: string
): Promise<ValidationResult> {
  return await checkUploadedItemCodes(rows, file1Name, companyId);
}

// ─── Validation: duplicate_name_check ────────────────────────────────────────

/** Group rows by normalised name; rows are numbered as spreadsheet rows (header = 1). */
function groupRowsByNormalizedName(
  rows: Record<string, unknown>[],
  nameCol: string
): Map<string, { row: number; original: string }[]> {
  const groups = new Map<string, { row: number; original: string }[]>();
  rows.forEach((row, idx) => {
    const raw = String(row[nameCol] ?? "").trim();
    if (!raw) return;
    const norm = normalizeName(raw);
    const group = groups.get(norm);
    if (group) group.push({ row: idx + 2, original: raw });
    else groups.set(norm, [{ row: idx + 2, original: raw }]);
  });
  return groups;
}

async function runDuplicateNameCheck(
  _companyId: number,
  rows: Record<string, unknown>[],
  file1Name: string
): Promise<ValidationResult> {
  const nameCol = detectColumn(rows, NAME_HEADERS);
  if (!nameCol) {
    return {
      validationType: "duplicate_name_check",
      file1Name,
      file2Name: null,
      summary: { totalChecked: 0, message: "Could not detect a name column in the file." },
      errors: [{ message: `No name column found. Expected one of: ${NAME_HEADERS.slice(0, 5).join(", ")}` }],
      warnings: [],
      suggestedFixes: [],
      cleanedExcel: null,
    };
  }

  const groups = groupRowsByNormalizedName(rows, nameCol);

  const errors: ValidationItem[] = [];
  const warnings: ValidationItem[] = [];
  const suggestedFixes: SuggestedFix[] = [];
  const cleanedRows: Record<string, unknown>[] = [];
  let duplicateGroups = 0;
  let duplicateItems = 0;

  // Assign group letters A, B, C…
  const rowAnnotations = new Map<number, { group: string; suggested: string; norm: string }>();

  for (const [norm, members] of groups) {
    if (members.length < 2) continue;
    duplicateGroups++;
    duplicateItems += members.length;

    const baseName = members[0].original; // keep as-is
    members.forEach((m, i) => {
      const suffix = i === 0 ? "" : ` - ${String.fromCharCode(65 + i)}`; // A=65
      const suggested = i === 0 ? baseName : `${baseName}${suffix}`;
      rowAnnotations.set(m.row, { group: norm, suggested, norm });

      if (i === 0) {
        warnings.push({
          row: m.row,
          value: m.original,
          message: `Possible duplicate group: "${norm}" (${members.length} matches)`,
          detail: `Keep as: "${suggested}"`,
        });
      } else {
        errors.push({
          row: m.row,
          value: m.original,
          message: `Likely duplicate of "${members[0].original}" (normalises to "${norm}")`,
          detail: `Suggested rename: "${suggested}"`,
        });
        suggestedFixes.push({
          original: m.original,
          suggested,
          reason: `Normalises to same base name "${norm}" as "${members[0].original}"`,
        });
      }
    });
  }

  rows.forEach((row, idx) => {
    const rowNum = idx + 2;
    const ann = rowAnnotations.get(rowNum);
    cleanedRows.push({
      ...row,
      _NormalizedName: ann ? ann.norm : normalizeName(String(row[nameCol] ?? "")),
      _DuplicateGroup: ann ? ann.group : "",
      _SuggestedName: ann ? ann.suggested : row[nameCol],
    });
  });

  const wb = createWorkbook();
  jsonToSheet(wb, cleanedRows, "Duplicate Analysis");
  const excelBuf = await writeWorkbook(wb);
  const cleanedExcel = excelBuf.toString("base64");

  return {
    validationType: "duplicate_name_check",
    file1Name,
    file2Name: null,
    summary: {
      totalChecked: rows.length,
      duplicateGroups,
      duplicateItems,
      nameColumn: nameCol,
      message:
        duplicateGroups > 0
          ? `Found ${duplicateGroups} duplicate group(s) covering ${duplicateItems} row(s)`
          : "No duplicate names detected",
    },
    errors,
    warnings,
    suggestedFixes,
    cleanedExcel,
  };
}

// ─── Stub validators ──────────────────────────────────────────────────────────

function notImplemented(validationType: string, file1Name: string): ValidationResult {
  return {
    validationType,
    file1Name,
    file2Name: null,
    summary: { message: "This validation type is not yet implemented." },
    errors: [],
    warnings: [{ message: `"${validationType}" validation is coming soon.` }],
    suggestedFixes: [],
    cleanedExcel: null,
  };
}

// ─── Route registration ───────────────────────────────────────────────────────

// multipart/form-data from client/src/pages/ai-validation-page/useAiValidationPageState.tsx: file1/file2
// are consumed by multer; validationType is the only text field.
const runValidationInput = {
  query: emptyQuery,
  body: z.strictObject({ validationType: z.string().optional() }),
} satisfies RequestSchemas;

export function registerAiValidationRoutes(app: Express) {
  const fileFields = spreadsheetUpload.fields([
    { name: "file1", maxCount: 1 },
    { name: "file2", maxCount: 1 },
  ]);

  app.post("/api/ai-validation/run", requireAuth, fileFields, validateRequest(runValidationInput), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const validationType = String(req.body.validationType ?? "").trim();
      if (!validationType) return res.status(400).json({ message: "validationType is required" });

      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const f1 = files?.file1?.[0];

      const REQUIRES_FILE: Record<string, boolean> = {
        item_code_check: true,
        duplicate_name_check: true,
        statement_compare: true,
        po_compare: true,
        amount_total_check: true,
        currency_conversion_check: true,
      };

      if (REQUIRES_FILE[validationType] && !f1) {
        return res.status(400).json({ message: "A file is required for this validation type" });
      }

      let result: ValidationResult;

      switch (validationType) {
        case "item_code_check": {
          const file = defined(f1, "required validation file");
          const rows = await parseFile(file.buffer, file.originalname);
          result = await runItemCodeCheck(companyId, rows, file.originalname);
          break;
        }
        case "duplicate_name_check": {
          const file = defined(f1, "required validation file");
          const rows = await parseFile(file.buffer, file.originalname);
          result = await runDuplicateNameCheck(companyId, rows, file.originalname);
          break;
        }
        default:
          result = notImplemented(validationType, f1?.originalname ?? "");
      }

      res.json(result);
    } catch (err: unknown) {
      logger.error("[AI Validation] run error:", { error: getErrorMessage(err) });
      sendHttpError(res, err);
    }
  });
}
