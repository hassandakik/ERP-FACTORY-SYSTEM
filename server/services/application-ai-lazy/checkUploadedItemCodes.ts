// Extracted from server/routes/application-ai-lazy/aiValidationRoutes.ts
import { db } from "../../db";
import { createWorkbook, jsonToSheet, writeWorkbook } from "../../excelHelper";
import { stockItems, stockItemCodeAliases } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";

export interface ValidationItem {
  row?: number;
  value?: string;
  message: string;
  detail?: string;
}

export interface SuggestedFix {
  original: string;
  suggested: string;
  reason: string;
}

export interface ValidationResult {
  validationType: string;
  file1Name: string | null;
  file2Name: string | null;
  summary: Record<string, unknown>;
  errors: ValidationItem[];
  warnings: ValidationItem[];
  suggestedFixes: SuggestedFix[];
  cleanedExcel: string | null; // base64 .xlsx
}

const CODE_HEADERS = [
  "code",
  "item code",
  "item_code",
  "sku",
  "article",
  "article code",
  "product code",
  "barcode",
  "part number",
  "part_number",
  "itemcode",
];

export function detectColumn(rows: Record<string, unknown>[], candidates: string[]): string | null {
  if (!rows.length) return null;
  const keys = Object.keys(rows[0]);
  for (const candidate of candidates) {
    const found = keys.find((k) => k.toLowerCase().trim() === candidate);
    if (found) return found;
  }
  // fuzzy: check if any key *contains* one of the candidates
  for (const candidate of candidates) {
    const found = keys.find((k) => k.toLowerCase().includes(candidate));
    if (found) return found;
  }
  return null;
}

function levenshtein(a: string, b: string): number {
  const m = a.length,
    n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function closeMatchThreshold(code: string): number {
  const len = code.length;
  if (len <= 4) return 1;
  if (len <= 8) return 2;
  return 3;
}

/** Up to three database codes within the close-match distance of `lower`, nearest first. */
function closestDbCodes(lower: string, allDbCodes: string[]): { dbCode: string; dist: number }[] {
  return allDbCodes
    .map((dbCode) => ({ dbCode, dist: levenshtein(lower, dbCode) }))
    .filter(({ dist }) => dist > 0 && dist <= closeMatchThreshold(lower))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3);
}

export async function checkUploadedItemCodes(
  rows: Record<string, unknown>[],
  file1Name: string,
  companyId: number
): Promise<ValidationResult> {
  const codeCol = detectColumn(rows, CODE_HEADERS);
  if (!codeCol) {
    return {
      validationType: "item_code_check",
      file1Name,
      file2Name: null,
      summary: { totalChecked: 0, message: "Could not detect a code column in the file." },
      errors: [{ message: `No code column found. Expected one of: ${CODE_HEADERS.slice(0, 5).join(", ")}` }],
      warnings: [],
      suggestedFixes: [],
      cleanedExcel: null,
    };
  }

  // Load DB codes
  const [dbPrimary, dbAliases] = await Promise.all([
    db
      .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name })
      .from(stockItems)
      .where(and(eq(stockItems.companyId, companyId), eq(stockItems.active, true), isNull(stockItems.deletedAt))),
    db
      .select({ aliasCode: stockItemCodeAliases.aliasCode, stockItemId: stockItemCodeAliases.stockItemId })
      .from(stockItemCodeAliases)
      .where(eq(stockItemCodeAliases.companyId, companyId)),
  ]);

  const primaryMap = new Map(dbPrimary.map((r) => [r.code?.toLowerCase() ?? "", r]));
  const aliasMap = new Map(dbAliases.map((a) => [a.aliasCode.toLowerCase(), a.stockItemId]));
  const allDbCodes = [...primaryMap.keys(), ...aliasMap.keys()];

  // Count codes in upload (for intra-file duplicate detection)
  const uploadCodeCounts = new Map<string, number>();
  for (const row of rows) {
    const raw = String(row[codeCol] ?? "").trim();
    if (!raw) continue;
    const lower = raw.toLowerCase();
    uploadCodeCounts.set(lower, (uploadCodeCounts.get(lower) ?? 0) + 1);
  }

  const errors: ValidationItem[] = [];
  const warnings: ValidationItem[] = [];
  const suggestedFixes: SuggestedFix[] = [];
  const cleanedRows: Record<string, unknown>[] = [];

  let found = 0,
    missing = 0,
    duplicateInFile = 0,
    closeMatches = 0;
  const seenInFile = new Set<string>();

  rows.forEach((row, idx) => {
    const raw = String(row[codeCol] ?? "").trim();
    if (!raw) {
      cleanedRows.push({ ...row, _Status: "empty", _Detail: "No code value" });
      warnings.push({ row: idx + 2, message: "Empty code cell" });
      return;
    }
    const lower = raw.toLowerCase();
    let status: string;
    let detail = "";

    // Duplicate within file
    if (seenInFile.has(lower)) {
      duplicateInFile++;
      errors.push({ row: idx + 2, value: raw, message: `Duplicate code within file: "${raw}"` });
      status = "Duplicate (file)";
    } else {
      seenInFile.add(lower);

      const primary = primaryMap.get(lower);
      const aliasItemId = aliasMap.get(lower);
      if (primary) {
        found++;
        status = "Found (primary)";
        detail = primary.name ?? "";
      } else if (aliasItemId !== undefined) {
        found++;
        status = "Found (alias)";
        const itemId = aliasItemId;
        const item = dbPrimary.find((i) => i.id === itemId);
        detail = item ? `Alias of: ${item.name}` : "Alias";
      } else {
        // Check close matches
        const close = closestDbCodes(lower, allDbCodes);

        if (close.length) {
          closeMatches++;
          status = "Close Match";
          detail = close.map((c) => c.dbCode).join(", ");
          warnings.push({
            row: idx + 2,
            value: raw,
            message: `"${raw}" not found — close matches: ${detail}`,
            detail: `Levenshtein distance: ${close[0].dist}`,
          });
          suggestedFixes.push({
            original: raw,
            suggested: close[0].dbCode,
            reason: `Closest match in database (distance ${close[0].dist})`,
          });
        } else {
          missing++;
          status = "Missing";
          errors.push({ row: idx + 2, value: raw, message: `Code "${raw}" not found in stock items or aliases` });
        }
      }
    }

    cleanedRows.push({ ...row, _Status: status, _Detail: detail });
  });

  // Build cleaned Excel
  const wb = createWorkbook();
  jsonToSheet(wb, cleanedRows, "Validation Results");
  const excelBuf = await writeWorkbook(wb);
  const cleanedExcel = excelBuf.toString("base64");

  return {
    validationType: "item_code_check",
    file1Name,
    file2Name: null,
    summary: {
      totalChecked: rows.length,
      found,
      missing,
      duplicateInFile,
      closeMatches,
      codeColumn: codeCol,
      message: `${found} found, ${missing} missing, ${duplicateInFile} duplicates in file, ${closeMatches} close matches`,
    },
    errors,
    warnings,
    suggestedFixes,
    cleanedExcel,
  };
}
