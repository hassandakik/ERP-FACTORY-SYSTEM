// Extracted from ./engine.ts
import ExcelJS from "exceljs";
import { paintExcelRow, type ResolvedUniversalExcelAppearance } from "./design";
import {
  MAX_EXCEL_COLUMNS,
  safeText,
  sourceRows,
  type UniversalExcelColumn,
  type UniversalExcelGroupedSheet,
  type UniversalExcelTableSheet,
  type UniversalExcelWorkbookSpec,
} from "./engineAsCell";

function displayDate(date: Date, format: UniversalExcelWorkbookSpec["dateFormat"]): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return format === "mm/dd/yyyy" ? month + "/" + day + "/" + year : day + "/" + month + "/" + year;
}

function invalidColumnMetadata(column: UniversalExcelColumn): boolean {
  const invalidWidth = column.width != null && (!Number.isFinite(column.width) || column.width <= 0);
  const missingSources = column.value && !column.sourceKeys?.length;
  const keys = [...(column.sourceKeys ?? []), ...(column.permissionTags ?? [])];
  if (column.currencyKey !== undefined) keys.push(column.currencyKey);
  return Boolean(invalidWidth || missingSources || keys.some((key) => !key.trim()));
}

function validateColumn(column: UniversalExcelColumn, seen: Set<string>): void {
  if (
    !column.key.trim() ||
    !column.header.trim() ||
    seen.has(column.key) ||
    invalidColumnMetadata(column)
  ) {
    throw new Error("Invalid or duplicate column: " + column.key);
  }
}

function addCoveredKeys(column: UniversalExcelColumn, covered: Set<string>): void {
  covered.add(column.key);
  for (const key of column.sourceKeys ?? []) covered.add(key);
  if (column.currencyKey) covered.add(column.currencyKey);
}

export function resolveColumns(
  sheet: UniversalExcelTableSheet | UniversalExcelGroupedSheet,
  allowed: ReadonlySet<string>
): UniversalExcelColumn[] {
  const present = new Set<string>();
  for (const row of sourceRows(sheet)) {
    for (const key of Object.keys(row)) present.add(key);
  }
  const selected: UniversalExcelColumn[] = [];
  const seen = new Set<string>();
  const coveredSourceKeys = new Set<string>();
  const discovered = (sheet.discoverColumns ?? []).filter(
    (column) => present.has(column.key) || column.sourceKeys?.some((key) => present.has(key))
  );
  for (const column of [...sheet.columns, ...(sheet.dynamicColumns ?? []), ...discovered]) {
    validateColumn(column, seen);
    seen.add(column.key);
    addCoveredKeys(column, coveredSourceKeys);
    if (column.permissionTag && !allowed.has(column.permissionTag)) continue;
    if (column.permissionTags?.some((tag) => !allowed.has(tag))) continue;
    selected.push(column);
  }
  if (selected.length === 0 || selected.length > MAX_EXCEL_COLUMNS) {
    throw new Error("Excel sheet must contain 1 to 16384 visible columns");
  }
  if (sheet.strictColumns !== false) {
    // Keys blocked by permission are allowed in source only to avoid leaking
    // their contents into the output. Unrecognized fields fail rather than
    // silently disappearing (even if they only occur after row 200).
    for (const key of present) {
      if (!coveredSourceKeys.has(key)) throw new Error("Unmapped Excel export column: " + key + " in " + sheet.name);
    }
  }
  return selected;
}

export function styleMetadata(
  ws: ExcelJS.Worksheet,
  spec: UniversalExcelWorkbookSpec,
  width: number,
  design: ResolvedUniversalExcelAppearance
): void {
  const timestamp = spec.exportedAt ?? new Date();
  if (!Number.isFinite(timestamp.getTime())) throw new Error("Invalid export timestamp");
  const parts = [
    design.showCompanyName && spec.companyName ? "Company: " + spec.companyName : "",
    spec.currencyCode ? "Currency: " + spec.currencyCode : "",
    design.showExportDate ? "Exported: " + displayDate(timestamp, spec.dateFormat ?? design.dateFormat) : "",
  ].filter(Boolean);
  const filters = (spec.filters ?? []).map((f) => f.label + ": " + f.value).join(" | ");
  if (width > 1) ws.mergeCells(1, 1, 1, width);
  ws.getCell(1, 1).value = safeText(spec.title);
  ws.getCell(1, 1).font = {
    name: "Aptos Display",
    bold: true,
    color: { argb: design.palette.onPrimary },
    size: 16,
  };
  paintExcelRow(ws, 1, width, design.palette.primary);
  ws.getRow(1).height = 34;
  if (width > 1) ws.mergeCells(2, 1, 2, width);
  ws.getCell(2, 1).value = safeText(parts.join(" | "));
  if (width > 1) ws.mergeCells(3, 1, 3, width);
  ws.getCell(3, 1).value = safeText(filters ? "Filters: " + filters : "Filters: All");
  ws.getCell(2, 1).font = { name: "Aptos", size: 10, color: { argb: design.palette.bodyText } };
  ws.getCell(3, 1).font = { name: "Aptos", size: 9, color: { argb: design.palette.mutedText }, italic: true };
  ws.getRow(2).height = 20;
  ws.getRow(3).height = 19;
  if (design.showBranding) {
    if (width > 1) ws.mergeCells(4, 1, 4, width);
    ws.getCell(4, 1).value = safeText(design.brandName);
    ws.getCell(4, 1).font = {
      name: "Aptos",
      size: 9,
      bold: true,
      color: { argb: design.palette.primary },
    };
    ws.getRow(4).height = 20;
  }
}
