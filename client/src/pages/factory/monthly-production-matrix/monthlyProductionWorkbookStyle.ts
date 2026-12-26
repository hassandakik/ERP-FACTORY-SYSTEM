/** Worksheet styling and internal-link helpers for the Monthly Production drill-down sheets. */
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type { ExcelJS } from "@/lib/excelHelper";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export const numberFormat = "#,##0";
export const weightFormat = excelNumberFormat("weight");
const sectionBlue = "FF1E40AF";
const darkBlue = "FF182437";
const headerFill = "FFE2E8F0";
const lightBlue = "FFDBEAFE";
const lightRow = "FFF8FAFC";

const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

const tabLink = (sheet: string, row: number) => "#'" + sheet + "'!A" + row;

/** Numeric internal hyperlink: cached number ensures the report is readable without recalculation. */
export function numericSheetLink(sheet: string, row: number, quantity: number): ExcelJS.CellFormulaValue {
  if (!Number.isSafeInteger(row) || row <= 0)
    throw new Error(factoryProductionText("factory-production.missingWorksheetDrillDown"));
  return {
    formula: 'HYPERLINK("' + tabLink(sheet, row) + '",' + quantity + ")",
    result: quantity,
  };
}

export function textSheetLink(sheet: string, row: number, label: string): ExcelJS.CellFormulaValue {
  return {
    formula: 'HYPERLINK("' + tabLink(sheet, row) + '","' + label.replaceAll('"', '""') + '")',
    result: label,
  };
}

export function initializeSheet(sheet: ExcelJS.Worksheet, title: string, headings: string[], widths: number[]) {
  const last = sheet.getColumn(headings.length).letter;
  sheet.mergeCells("A1:" + last + "1");
  sheet.getCell("A1").value = title;
  sheet.getCell("A1").font = { name: "Aptos Display", size: 17, bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getCell("A1").fill = fill(darkBlue);
  sheet.getCell("A1").alignment = { vertical: "middle", indent: 1 };
  sheet.getRow(1).height = 38;
  sheet.mergeCells("A2:" + last + "2");
  sheet.getCell("A2").value =
    "This sheet is part of the exported production snapshot. Click underlined quantities to open the next worksheet.";
  sheet.getCell("A2").font = { name: "Aptos", size: 10, color: { argb: "FF475569" } };
  sheet.getCell("A2").alignment = { vertical: "middle", indent: 1 };
  sheet.getRow(2).height = 26;
  const header = sheet.addRow(headings);
  header.height = 27;
  header.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = fill(headerFill);
    cell.font = { name: "Aptos", bold: true, size: 10, color: { argb: darkBlue } };
    cell.alignment = { vertical: "middle" };
  });
  widths.forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });
  sheet.views = [{ state: "frozen", ySplit: 3 }];
  sheet.pageSetup.orientation = "landscape";
  sheet.pageSetup.paperSize = 9;
  sheet.pageSetup.fitToPage = true;
  sheet.pageSetup.fitToWidth = 1;
  sheet.pageSetup.fitToHeight = 0;
  sheet.pageSetup.printTitlesRow = "1:3";
  sheet.pageSetup.margins = { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 };
  sheet.headerFooter.oddFooter = "&LBusiness OS Factory&CPage &P of &N";
}

export function section(sheet: ExcelJS.Worksheet, label: string, matrixRow: number): number {
  const row = sheet.addRow([
    label,
    "",
    "",
    "",
    "",
    textSheetLink("Monthly Production", matrixRow, factoryProductionText("factory-production.backToMatrix")),
  ]);
  sheet.mergeCells("A" + row.number + ":E" + row.number);
  row.height = 26;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = fill(sectionBlue);
    cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", indent: 1 };
  });
  return row.number;
}

export function styleDataRow(sheet: ExcelJS.Worksheet, rowNumber: number) {
  const row = sheet.getRow(rowNumber);
  row.height = 20;
  if (rowNumber % 2) {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = fill(lightRow);
    });
  }
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.alignment = { vertical: "middle" };
    cell.font = { name: "Aptos", size: 10, color: { argb: "FF0F172A" } };
  });
}

export function styleLink(cell: ExcelJS.Cell) {
  cell.font = { name: "Aptos", size: 10, underline: true, bold: true, color: { argb: "FF1D4ED8" } };
}

export function subtotal(sheet: ExcelJS.Worksheet, label: string, quantity: number, weight: number) {
  const row = sheet.addRow([label, quantity, weight, "", "", ""]);
  row.height = 23;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.fill = fill(lightBlue);
    cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: darkBlue } };
  });
  row.getCell(2).numFmt = numberFormat;
  row.getCell(3).numFmt = weightFormat;
  sheet.addRow([]);
}
