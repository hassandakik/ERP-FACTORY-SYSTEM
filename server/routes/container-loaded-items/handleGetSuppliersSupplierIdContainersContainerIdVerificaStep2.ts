// Extracted from ./registerContainerLoadedItemReportRoutesPart2.ts
import ExcelJS from "exceljs";
import type { handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1 } from "./handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1";

export function handleGetSuppliersSupplierIdContainersContainerIdVerificaStep2({
  supplier,
  supplierId,
  container,
  containerId,
  proforma,
  fullComparison,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetSuppliersSupplierIdContainersContainerIdVerificaStep1>>, { done: false }>,
  "supplier" | "supplierId" | "container" | "containerId" | "proforma" | "fullComparison"
>) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ERP POS System";
  workbook.created = new Date();

  const colors = {
    headerBg: "1F4E79",
    headerFont: "FFFFFF",
    overloadedBg: "FCE4EC",
    overloadedBorder: "C62828",
    shortBg: "FFF3E0",
    shortBorder: "E65100",
    notRequestedBg: "FFF9C4",
    notRequestedBorder: "F57F17",
    priceDiffBg: "E3F2FD",
    priceDiffBorder: "1565C0",
    okBg: "E8F5E9",
    summaryBg: "F5F5F5",
    titleBg: "263238",
    titleFont: "FFFFFF",
  };

  const thinBorder: Partial<import("exceljs").Borders> = {
    top: { style: "thin", color: { argb: "BDBDBD" } },
    left: { style: "thin", color: { argb: "BDBDBD" } },
    bottom: { style: "thin", color: { argb: "BDBDBD" } },
    right: { style: "thin", color: { argb: "BDBDBD" } },
  };

  type SheetRow = Record<string, string | number | boolean | null | undefined>;

  const addStyledSheet = (
    name: string,
    sectionTitle: string,
    sectionColor: string,
    columns: { header: string; key: string; width: number; numFmt?: string }[],
    data: SheetRow[],
    statusColorFn?: (row: SheetRow) => string | null
  ) => {
    const sheet = workbook.addWorksheet(name);

    const titleRow = sheet.addRow([`${sectionTitle}`]);
    titleRow.font = { bold: true, size: 14, color: { argb: colors.titleFont } };
    titleRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colors.titleBg } };
    titleRow.height = 30;
    titleRow.alignment = { vertical: "middle", horizontal: "left" };
    sheet.mergeCells(1, 1, 1, columns.length);

    const infoData = [
      ["Supplier", supplier?.legalName || `ID ${supplierId}`],
      ["Container", container?.containerNumber || `ID ${containerId}`],
      ["Proforma", proforma.reference],
      ["Date", new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })],
      ["Total Items", String(data.length)],
    ];
    for (const [label, value] of infoData) {
      const r = sheet.addRow([label, value]);
      r.getCell(1).font = { bold: true, size: 10, color: { argb: "616161" } };
      r.getCell(2).font = { size: 10 };
    }
    sheet.addRow([]);

    const headerRowNum = sheet.rowCount + 1;
    const headerRow = sheet.addRow(columns.map((c) => c.header));
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: colors.headerFont } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sectionColor } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = thinBorder;
    });

    columns.forEach((col, i) => {
      sheet.getColumn(i + 1).width = col.width;
      if (col.numFmt) sheet.getColumn(i + 1).numFmt = col.numFmt;
    });

    if (data.length === 0) {
      const emptyRow = sheet.addRow(["No items"]);
      sheet.mergeCells(sheet.rowCount, 1, sheet.rowCount, columns.length);
      emptyRow.getCell(1).alignment = { horizontal: "center" };
      emptyRow.getCell(1).font = { italic: true, color: { argb: "9E9E9E" } };
    } else {
      for (let i = 0; i < data.length; i++) {
        const item = data[i];
        const values = columns.map((c) => item[c.key]);
        const dataRow = sheet.addRow(values);
        const rowBg = statusColorFn ? statusColorFn(item) : i % 2 === 0 ? null : "F5F5F5";
        dataRow.eachCell((cell) => {
          cell.border = thinBorder;
          cell.alignment = { vertical: "middle" };
          if (rowBg) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowBg } };
          }
        });
      }

      sheet.addRow([]);
      const totalRow = sheet.addRow([
        "TOTAL",
        "",
        ...columns.slice(2).map((c) => {
          const sum = data.reduce((s: number, item) => {
            const value = item[c.key];
            return s + (typeof value === "number" ? value : 0);
          }, 0);
          return sum;
        }),
      ]);
      totalRow.font = { bold: true, size: 10 };
      totalRow.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colors.summaryBg } };
        cell.border = {
          top: { style: "double", color: { argb: "424242" } },
          bottom: { style: "double", color: { argb: "424242" } },
          left: thinBorder.left,
          right: thinBorder.right,
        };
      });
    }

    sheet.autoFilter = {
      from: { row: headerRowNum, column: 1 },
      to: { row: headerRowNum, column: columns.length },
    };
    return sheet;
  };

  addStyledSheet(
    "Full Comparison",
    "Container Verification - Full Comparison",
    colors.headerBg,
    [
      { header: "Barcode", key: "barcode", width: 18 },
      { header: "Item Name", key: "itemName", width: 28 },
      { header: "Expected Qty", key: "expectedQty", width: 14, numFmt: "#,##0" },
      { header: "Loaded Qty", key: "loadedQty", width: 14, numFmt: "#,##0" },
      { header: "Qty Diff", key: "qtyDiff", width: 12, numFmt: "+#,##0;-#,##0;0" },
      { header: "Proforma Price", key: "expPrice", width: 14, numFmt: "#,##0.00" },
      { header: "Loaded Price", key: "loadPrice", width: 14, numFmt: "#,##0.00" },
      { header: "Price Diff", key: "priceDiff", width: 12, numFmt: "+#,##0.00;-#,##0.00;0" },
      { header: "Status", key: "status", width: 16 },
    ],
    fullComparison,
    (item) => {
      if (item.status === "OVERLOADED") return colors.overloadedBg;
      if (item.status === "SHORT" || item.status === "MISSING") return colors.shortBg;
      if (item.status === "NOT REQUESTED") return colors.notRequestedBg;
      return null;
    }
  );
  return { workbook, colors, thinBorder, addStyledSheet };
}
