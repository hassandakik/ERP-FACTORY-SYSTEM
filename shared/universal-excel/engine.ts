/**
 * Universal Excel Export Engine — Phase 2.
 *
 * Opt-in workbook builder shared by ERP, Factory, and Properties. The data
 * adapter must supply authorized, complete records; this is NOT a replacement
 * for endpoint authentication, company scoping, or cost-field authorization.
 *
 * Do not insert decorative report rows into import templates: many parsers
 * depend on the first worksheet and absolute cell/header coordinates.
 */
import ExcelJS from "exceljs";
import {
  applyUniversalExcelPrintLayout,
  paintExcelRow,
  resolveUniversalExcelAppearance,
  styleUniversalExcelGroup,
  styleUniversalExcelTotal,
  type ResolvedUniversalExcelAppearance,
} from "./design";
import {
  MAX_EXCEL_ROWS,
  NAVY,
  UNIVERSAL_EXCEL_SCHEMA_VERSION,
  asCell,
  assertSheetName,
  defaultNumFmt,
  safeText,
  type UniversalExcelColumn,
  type UniversalExcelGroupedSheet,
  type UniversalExcelRecord,
  type UniversalExcelSheetResult,
  type UniversalExcelTableSheet,
  type UniversalExcelWorkbookSpec,
} from "./engineAsCell";
import { resolveColumns, styleMetadata } from "./engineHelpers";
import { reportColumnNumberFormat, reportRowNumberFormat } from "./reportNumberFormats";
export { UNIVERSAL_EXCEL_SCHEMA_VERSION } from "./engineAsCell";
export type {
  TrustedExcelFormula,
  UniversalExcelColumn,
  UniversalExcelColumnType,
  UniversalExcelCustomSheet,
  UniversalExcelGroup,
  UniversalExcelGroupedSheet,
  UniversalExcelMode,
  UniversalExcelRecord,
  UniversalExcelSheet,
  UniversalExcelSheetResult,
  UniversalExcelTableSheet,
  UniversalExcelWorkbookSpec,
} from "./engineAsCell";
const PALE = "FFEFF4FA";
const WHITE = "FFFFFFFF";

function writeRow(
  worksheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: readonly UniversalExcelColumn[],
  data: UniversalExcelRecord,
  validateRequired = true,
  reportMode = false
): void {
  const row = worksheet.getRow(rowNumber);
  for (let i = 0; i < columns.length; i += 1) {
    const column = columns[i];
    const value = column.value ? column.value(data) : data[column.key];
    if (validateRequired && columns[i].required && (value === undefined || value === null || value === "")) {
      throw new Error("Missing required Excel value for " + columns[i].key + " at row " + rowNumber);
    }
    const cell = row.getCell(i + 1);
    cell.value = asCell(value, column);
    if (reportMode && cell.value !== null && column.currencyKey && column.numFmt === undefined) {
      cell.numFmt = reportRowNumberFormat(column, data);
    }
  }
}

function fillRow(worksheet: ExcelJS.Worksheet, rowNumber: number, count: number, color: string): void {
  const row = worksheet.getRow(rowNumber);
  for (let i = 1; i <= count; i += 1) {
    row.getCell(i).fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
  }
}

function styleHeader(
  ws: ExcelJS.Worksheet,
  rowNumber: number,
  columns: readonly UniversalExcelColumn[],
  design?: ResolvedUniversalExcelAppearance
): void {
  const row = ws.getRow(rowNumber);
  row.height = design ? 28 : 24;
  for (let i = 0; i < columns.length; i += 1) {
    const cell = row.getCell(i + 1);
    cell.value = safeText(columns[i].header);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: design?.palette.primary ?? NAVY } };
    cell.font = {
      name: "Aptos",
      bold: true,
      color: { argb: design?.palette.onPrimary ?? WHITE },
      size: 10,
    };
    cell.alignment = {
      horizontal:
        columns[i].type === "integer" ||
        columns[i].type === "decimal" ||
        columns[i].type === "money" ||
        columns[i].type === "percentage"
          ? "right"
          : "left",
      vertical: "middle",
      wrapText: true,
    };
  }
}

function renderDataSheet(
  workbook: ExcelJS.Workbook,
  spec: UniversalExcelWorkbookSpec,
  sheet: UniversalExcelTableSheet | UniversalExcelGroupedSheet,
  allowed: ReadonlySet<string>
): UniversalExcelSheetResult {
  const cols = resolveColumns(sheet, allowed);
  const design = spec.mode === "report" ? resolveUniversalExcelAppearance(spec.appearance) : undefined;
  const headerRow = sheet.headerRow ?? (spec.mode === "import-template" ? 1 : 5);
  if (!Number.isSafeInteger(headerRow) || headerRow < (spec.mode === "report" ? 5 : 1)) {
    throw new Error("Invalid header position for " + sheet.name);
  }
  if (spec.mode === "report" && sheet.prefaceRows?.length) {
    throw new Error("Preface rows are reserved for import templates");
  }
  if ((sheet.prefaceRows?.length ?? 0) >= headerRow) {
    throw new Error("Preface rows overlap the import header in " + sheet.name);
  }
  const ws = workbook.addWorksheet(sheet.name);
  if (design) {
    styleMetadata(ws, spec, cols.length, design);
    // PNG/JPEG logos are rendered only in the fixed report metadata area.
    // Import templates and the actual table header/data are never shifted.
    if (design.showBranding && design.logoDataUrl && cols.length >= 5) {
      const extension = design.logoDataUrl.startsWith("data:image/png;") ? "png" : "jpeg";
      const imageId = workbook.addImage({ base64: design.logoDataUrl, extension });
      ws.addImage(imageId, {
        tl: { col: cols.length - 1.5, row: 1.15 },
        ext: { width: 68, height: 34 },
        editAs: "oneCell",
      });
    }
  }
  for (let i = 0; i < (sheet.prefaceRows?.length ?? 0); i += 1) {
    const preface = sheet.prefaceRows![i];
    if (preface.length > cols.length) throw new Error("Preface width exceeds column count");
    for (let j = 0; j < preface.length; j += 1) {
      ws.getRow(i + 1).getCell(j + 1).value = safeText(preface[j]);
    }
  }
  for (let i = 0; i < cols.length; i += 1) {
    const col = ws.getColumn(i + 1);
    col.width = cols[i].width ?? 18;
    const dateFormat = spec.dateFormat ?? design?.dateFormat;
    const defaultFormat = design
      ? reportColumnNumberFormat(cols[i], spec.currencyCode, dateFormat)
      : defaultNumFmt(cols[i].type, dateFormat);
    col.numFmt = cols[i].numFmt ?? defaultFormat ?? "General";
    if (design) {
      const numericColumn = ["integer", "decimal", "money", "percentage", "formula"].includes(cols[i].type ?? "");
      col.alignment = {
        vertical: "middle",
        horizontal: numericColumn ? "right" : cols[i].type === "date" ? "center" : "left",
      };
    }
  }
  styleHeader(ws, headerRow, cols, design);
  let next = headerRow + 1;
  let count = 0;
  let lastDataRow = headerRow;
  let detailRowIndex = 0;
  const detailCount =
    sheet.kind === "table" ? sheet.rows.length : sheet.groups.reduce((total, group) => total + group.rows.length, 0);
  // Uniformly skip zebra fills on large reports; no partial styling and no
  // millions of unnecessary per-cell style allocations.
  const useAlternating = design !== undefined && design.alternateRows && detailCount <= design.maxAlternatingRows;
  const put = (record: UniversalExcelRecord, validateRequired = true, isDetail = true) => {
    if (next > MAX_EXCEL_ROWS) throw new Error("Excel worksheet row limit exceeded: " + sheet.name);
    writeRow(ws, next, cols, record, validateRequired, spec.mode === "report");
    if (isDetail) {
      if (useAlternating && detailRowIndex % 2 === 1) {
        paintExcelRow(ws, next, cols.length, design!.palette.alternating);
      }
      detailRowIndex += 1;
    }
    lastDataRow = next++;
    count += 1;
  };
  const footer = (record: UniversalExcelRecord, kind: "subtotal" | "grand-total") => {
    put(record, false, false);
    if (design) {
      styleUniversalExcelTotal(ws, next - 1, cols.length, design, kind);
    } else {
      const footerRow = ws.getRow(next - 1);
      footerRow.font = { bold: true, color: { argb: NAVY } };
      fillRow(ws, next - 1, cols.length, PALE);
    }
  };
  if (sheet.kind === "table") {
    for (const record of sheet.rows) put(record);
  } else {
    for (const group of sheet.groups) {
      if (next > MAX_EXCEL_ROWS) throw new Error("Excel worksheet row limit exceeded: " + sheet.name);
      const rowNo = next++;
      if (cols.length > 1) ws.mergeCells(rowNo, 1, rowNo, cols.length);
      const groupCell = ws.getRow(rowNo).getCell(1);
      groupCell.value = safeText(group.label);
      if (design) {
        styleUniversalExcelGroup(ws, rowNo, cols.length, design);
      } else {
        groupCell.font = { bold: true, color: { argb: NAVY } };
        groupCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PALE } };
      }
      detailRowIndex = 0;
      for (const record of group.rows) put(record);
      if (group.footer) footer(group.footer, "subtotal");
    }
  }
  if (sheet.footer) footer(sheet.footer, "grand-total");
  const enableFilter = sheet.autoFilter ?? (spec.mode === "report" && sheet.kind === "table");
  if (enableFilter) {
    ws.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: Math.max(headerRow, lastDataRow - (sheet.footer ? 1 : 0)), column: cols.length },
    };
  }
  if (sheet.freezeHeader ?? spec.mode === "report") {
    ws.views = [{ state: "frozen", xSplit: 0, ySplit: headerRow }];
  }
  if (design) {
    applyUniversalExcelPrintLayout(ws, {
      title: spec.title,
      headerRow,
      lastRow: next - 1,
      columnCount: cols.length,
      design,
    });
  }
  return { name: sheet.name, kind: sheet.kind, headerRow, dataRows: count, columns: cols.map((c) => c.key) };
}

/**
 * Builds a new workbook but performs NO I/O. Server and client adapters must
 * reuse their established safe ExcelJS writing paths.
 */
export function buildUniversalExcelWorkbook(spec: UniversalExcelWorkbookSpec): {
  workbook: ExcelJS.Workbook;
  results: UniversalExcelSheetResult[];
} {
  if (
    spec.schemaVersion !== UNIVERSAL_EXCEL_SCHEMA_VERSION ||
    !spec.title.trim() ||
    !spec.sheets.length ||
    !["report", "import-template"].includes(spec.mode)
  ) {
    throw new Error("Invalid universal Excel export specification");
  }
  const workbook = new ExcelJS.Workbook();
  workbook.creator =
    spec.mode === "report" ? resolveUniversalExcelAppearance(spec.appearance).brandName : "Dakzo Systems";
  workbook.created = spec.exportedAt ?? new Date();
  const names = new Set<string>();
  const allowed = new Set(spec.allowedColumnTags ?? []);
  const results: UniversalExcelSheetResult[] = [];
  for (const sheet of spec.sheets) {
    assertSheetName(sheet.name, names);
    if (sheet.kind === "custom") {
      // Custom layouts retain exact structure; the caller controls its
      // permissions and must supply already-authorized data.
      sheet.build(workbook.addWorksheet(sheet.name));
      results.push({ name: sheet.name, kind: "custom", headerRow: null, dataRows: 0, columns: [] });
      continue;
    }
    results.push(renderDataSheet(workbook, spec, sheet, allowed));
  }
  return { workbook, results };
}
