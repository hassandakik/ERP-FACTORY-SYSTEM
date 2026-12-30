// Extracted from ./containerExportEnhancements.ts
import { XL } from "@shared/reportColors";
import type ExcelJS from "exceljs";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type { createContainerExportHelpers } from "./createContainerExportHelpers";

interface ContainerExportLineItem {
  stockItemCode?: string | null;
  stockItemName?: string | null;
  quantity?: string | number | null;
  rate?: string | number | null;
  lineTotal?: string | number | null;
}

interface ContainerExportPurchaseOrder {
  currency?: string | null;
  freight?: string | number | null;
  surcharge?: string | number | null;
  fumigation?: string | number | null;
  documentCharges?: string | number | null;
  discount?: string | number | null;
  otherCharges?: string | number | null;
  lineItems?: ContainerExportLineItem[] | null;
}

interface ContainerExportPayload {
  container?: {
    containerNumber?: string | null;
    numberPlate?: string | null;
    truckNumber?: string | null;
    supplierCode?: string | null;
    supplierName?: string | null;
  } | null;
  supplier?: {
    code?: string | null;
    legalName?: string | null;
  } | null;
  purchaseOrders?: ContainerExportPurchaseOrder[] | null;
}

function resolveContainerFormats(metadata: ContainerExportPayload | null) {
  // The raw rows and charges aggregate PO amounts. A symbol is safe only when all POs identify one currency.
  const currencies = (metadata?.purchaseOrders ?? []).map((po) => po.currency?.trim().toUpperCase());
  const currency = currencies[0];
  const uniformCurrency = currency && /^[A-Z][A-Z0-9]{1,9}$/.test(currency) && currencies.every((c) => c === currency);
  const moneyFmt = uniformCurrency ? excelNumberFormat("money", { currencyCode: currency }) : "#,##0.00";
  const rateFmt = uniformCurrency
    ? excelNumberFormat("unit-price", { currencyCode: currency })
    : excelNumberFormat("decimal", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const quantityFmt = excelNumberFormat("decimal");
  return { moneyFmt, rateFmt, quantityFmt };
}

function appendContainerDetailRows(
  worksheet: ExcelJS.Worksheet,
  rows: ReturnType<ReturnType<typeof createContainerExportHelpers>["readFullExportRows"]>,
  { moneyFmt, rateFmt, quantityFmt }: ReturnType<typeof resolveContainerFormats>,
  applyBorder: ReturnType<typeof createContainerExportHelpers>["applyBorder"]
): void {
  rows.forEach((item, index) => {
    const row = worksheet.addRow([index + 1, item.code, item.name, item.quantity, item.rate, item.value]);
    const even = (index + 1) % 2 === 0;
    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      if (even) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.panel } };
      }
      cell.font = { size: 10, color: { argb: XL.ink } };
      cell.alignment = {
        horizontal: columnNumber === 3 ? "left" : "center",
        vertical: "middle",
        wrapText: columnNumber === 3,
      };
      applyBorder(cell);
    });
    row.getCell(4).numFmt = quantityFmt;
    row.getCell(5).numFmt = rateFmt;
    row.getCell(6).numFmt = moneyFmt;
  });
}

export function createFullExportSheetPreparer({
  isSimpleFullExportSheet,
  readFullExportRows,
  supplierLabel,
  styleTitleRow,
  containerNumber,
  truckNumber,
  styleInfoRow,
  styleHeaderRow,
  applyBorder,
  collectFullExportCharges,
}: Pick<
  ReturnType<typeof createContainerExportHelpers>,
  | "isSimpleFullExportSheet"
  | "readFullExportRows"
  | "supplierLabel"
  | "styleTitleRow"
  | "containerNumber"
  | "truckNumber"
  | "styleInfoRow"
  | "styleHeaderRow"
  | "applyBorder"
  | "collectFullExportCharges"
>) {
  function prepareFullExportSheet(worksheet: ExcelJS.Worksheet, metadata: ContainerExportPayload | null): void {
    if (!isSimpleFullExportSheet(worksheet)) return;

    const rows = readFullExportRows(worksheet);
    const { moneyFmt, rateFmt, quantityFmt } = resolveContainerFormats(metadata);
    // ExcelJS's spliceRows(1, rowCount) leaves the rows in place when nothing sits
    // below them, which left the raw export on top of the rebuilt sheet (and the
    // title merge stamped "CODE" across row 1). Removing one row at a time from
    // the bottom actually empties the sheet.
    for (let rowNumber = worksheet.rowCount; rowNumber >= 1; rowNumber -= 1) worksheet.spliceRows(rowNumber, 1);
    worksheet.columns = [
      { key: "no", width: 6 },
      { key: "code", width: 18 },
      { key: "description", width: 52 },
      { key: "qty", width: 12 },
      { key: "rate", width: 14 },
      { key: "total", width: 16 },
    ];

    worksheet.addRow([supplierLabel(metadata), "", "", "", "", ""]);
    worksheet.mergeCells("A1:F1");
    styleTitleRow(worksheet.getRow(1));

    worksheet.addRow([`CONTAINER: ${containerNumber(metadata)}`, "", "", "", `TRUCK: ${truckNumber(metadata)}`, ""]);
    worksheet.mergeCells("A2:D2");
    worksheet.mergeCells("E2:F2");
    styleInfoRow(worksheet.getRow(2));

    worksheet.addRow(["NO", "CODE", "DESCRIPTION", "Q'TY", "RATE", "TOTAL"]);
    styleHeaderRow(worksheet.getRow(3));

    appendContainerDetailRows(worksheet, rows, { moneyFmt, rateFmt, quantityFmt }, applyBorder);

    const totalRowNumber = 4 + rows.length;
    const totalRow = worksheet.getRow(totalRowNumber);
    totalRow.getCell(1).value = "TOTAL";
    worksheet.mergeCells(`A${totalRowNumber}:C${totalRowNumber}`);
    totalRow.getCell(4).value = rows.reduce((sum, item) => sum + item.quantity, 0);
    totalRow.getCell(5).value = "TOTAL VALUE";
    totalRow.getCell(6).value = rows.reduce((sum, item) => sum + item.value, 0);
    totalRow.height = 24;
    totalRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brand } };
      cell.font = { bold: true, color: { argb: XL.white }, size: 10 };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      applyBorder(cell);
    });
    totalRow.getCell(4).numFmt = quantityFmt;
    totalRow.getCell(6).numFmt = moneyFmt;

    const charges = collectFullExportCharges(metadata);
    let finalRowNumber = totalRowNumber;
    if (charges.length > 0) {
      finalRowNumber += 1;
      const chargesHeaderRow = worksheet.getRow(finalRowNumber);
      chargesHeaderRow.getCell(4).value = "EXTRA CHARGES";
      worksheet.mergeCells(`D${finalRowNumber}:F${finalRowNumber}`);
      styleHeaderRow(chargesHeaderRow);

      for (const charge of charges) {
        finalRowNumber += 1;
        const row = worksheet.getRow(finalRowNumber);
        row.getCell(4).value = charge.label;
        worksheet.mergeCells(`D${finalRowNumber}:E${finalRowNumber}`);
        row.getCell(6).value = charge.amount;
        row.height = 21;
        row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
          cell.font = { size: 10, color: { argb: XL.ink } };
          cell.alignment = {
            horizontal: columnNumber === 4 ? "left" : columnNumber === 6 ? "right" : "center",
            vertical: "middle",
          };
          applyBorder(cell);
        });
        row.getCell(6).numFmt = moneyFmt;
      }

      finalRowNumber += 1;
      const chargesTotalRow = worksheet.getRow(finalRowNumber);
      chargesTotalRow.getCell(4).value = "TOTAL EXTRA CHARGES";
      worksheet.mergeCells(`D${finalRowNumber}:E${finalRowNumber}`);
      chargesTotalRow.getCell(6).value = charges.reduce((sum, charge) => sum + charge.amount, 0);
      chargesTotalRow.height = 23;
      chargesTotalRow.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brandTint } };
        cell.font = { bold: true, color: { argb: XL.ink }, size: 10 };
        cell.alignment = {
          horizontal: columnNumber === 4 ? "left" : columnNumber === 6 ? "right" : "center",
          vertical: "middle",
        };
        applyBorder(cell);
      });
      chargesTotalRow.getCell(6).numFmt = moneyFmt;
    }

    worksheet.views = [{ state: "frozen", xSplit: 0, ySplit: 3 }];
    worksheet.pageSetup.orientation = "portrait";
    worksheet.pageSetup.fitToPage = true;
    worksheet.pageSetup.fitToWidth = 1;
    worksheet.pageSetup.fitToHeight = 0;
    worksheet.pageSetup.horizontalCentered = true;
    worksheet.pageSetup.printArea = `A1:F${finalRowNumber}`;
    worksheet.pageSetup.printTitlesRow = "1:3";
    worksheet.pageSetup.margins = {
      left: 0.2,
      right: 0.2,
      top: 0.45,
      bottom: 0.45,
      header: 0.15,
      footer: 0.15,
    };
  }
  return { prepareFullExportSheet };
}
