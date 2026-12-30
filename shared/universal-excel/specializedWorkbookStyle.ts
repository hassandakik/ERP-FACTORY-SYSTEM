/**
 * Phase 8 — appearance adapter for non-tabular, formula-driven and
 * import-compatible workbooks.
 *
 * This only updates workbook metadata, optional existing report header cells,
 * and empty print headers. It MUST NOT change cells, formulas, merges, row
 * numbers, sheet visibility, protection, data validations, native number
 * formats, pictures, or the workbook's calculation setting.
 *
 * An import template gets *no worksheet mutation at all* — only creator
 * metadata — because external importers often depend on absolute cell
 * positions and their surrounding print/layout properties.
 */
import type ExcelJS from "exceljs";
import { resolveUniversalExcelAppearance, type UniversalExcelAppearance } from "./design";
import { applySheetAccent } from "./companyAccent";
import { defined } from "../defined";

export type SpecializedSheetPurpose = "report" | "import-template" | "formula-support";

export interface SpecializedWorkbookSheet {
  name: string;
  purpose?: SpecializedSheetPurpose;
  /** Optional existing header row, never insert a new row. */
  headerRow?: number;
  /** Apply the shared accent to existing header cells only if explicitly safe. */
  brandHeader?: boolean;
  /** Never replace existing print headers or footers. */
  printBrand?: boolean;
}

export interface SpecializedWorkbookStyleOptions {
  /** When supplied, require exact sheet order, including hidden support tabs. */
  expectedSheetNames?: readonly string[];
  sheets?: readonly SpecializedWorkbookSheet[];
  /** Required, so a new report cannot forget the company's saved design. */
  appearance: UniversalExcelAppearance | undefined;
}

/** Applies the shared accent to the existing, non-empty cells of a validated report header row. */
function brandHeaderRow(row: ExcelJS.Row, design: ReturnType<typeof resolveUniversalExcelAppearance>): void {
  row.height = Math.max(row.height || 0, 23);
  for (let col = 1; col <= row.cellCount; col += 1) {
    const cell = row.getCell(col);
    if (cell.value === null || cell.value === undefined) continue;
    cell.font = {
      ...cell.font,
      name: "Aptos",
      bold: true,
      color: { argb: design.palette.onPrimary },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: design.palette.primary },
    };
  }
}

export function styleSpecializedWorkbook(workbook: ExcelJS.Workbook, options: SpecializedWorkbookStyleOptions): void {
  const design = resolveUniversalExcelAppearance(options.appearance);
  const existing = workbook.worksheets.map((sheet) => sheet.name);
  const expectedSheetNames = options.expectedSheetNames;
  if (
    expectedSheetNames !== undefined &&
    (existing.length !== expectedSheetNames.length ||
      existing.some((name, index) => name !== expectedSheetNames[index]))
  ) {
    throw new Error("Specialized workbook sheet order changed");
  }
  const seen = new Set<string>();
  const sheetSettings = options.sheets ?? [];
  // Validate all directives before applying any style changes.
  for (const settings of sheetSettings) {
    if (seen.has(settings.name)) throw new Error("Duplicate specialized workbook sheet: " + settings.name);
    seen.add(settings.name);
    requireWorksheet(workbook, settings);
    if (settings.purpose === "import-template" && (settings.brandHeader || settings.printBrand)) {
      throw new Error("Import template layout must not be restyled");
    }
    if (settings.purpose === "formula-support" && settings.brandHeader) {
      throw new Error("Hidden formula support cannot be restyled");
    }
  }

  workbook.creator = design.brandName;
  for (const settings of sheetSettings) {
    const ws = defined(workbook.getWorksheet(settings.name), "validated worksheet");
    const purpose = settings.purpose ?? "report";
    if (purpose === "import-template" || purpose === "formula-support") continue;
    applySheetAccent(ws, design);
    // Existing report colors are intentionally preserved by default. Table
    // reports use the regular engine, not this specialized adapter.
    const applyBrandHeader = () => {
      if (settings.brandHeader) {
        brandHeaderRow(ws.getRow(defined(settings.headerRow, "validated report header row")), design);
      }
      if (
        settings.printBrand !== false &&
        design.printLayout &&
        design.showBranding &&
        ws.state === "visible" &&
        !ws.headerFooter.oddHeader
      ) {
        ws.headerFooter.oddHeader = "&L" + (design.headerText || design.brandName).replaceAll("&", "");
        if (design.footerText && !ws.headerFooter.oddFooter) ws.headerFooter.oddFooter = "&L" + design.footerText;
      }
    };
    applyBrandHeader();
  }
}

function requireWorksheet(workbook: ExcelJS.Workbook, settings: SpecializedWorkbookSheet) {
  const ws = workbook.getWorksheet(settings.name);
  if (!ws) throw new Error("Specialized workbook sheet not found: " + settings.name);
  if (settings.brandHeader) {
    if (
      settings.purpose !== "report" ||
      typeof settings.headerRow !== "number" ||
      !Number.isSafeInteger(settings.headerRow) ||
      settings.headerRow < 1 ||
      settings.headerRow > ws.rowCount ||
      ws.getRow(settings.headerRow).cellCount === 0
    ) {
      throw new Error("Invalid specialized report header position");
    }
  }
}
