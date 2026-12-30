/** The Excel list of one container's items without costs. The container page and POS download the same file. */
import type { Row } from "exceljs";
import { XL } from "@shared/reportColors";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";

export interface ContainerPackingList {
  supplier: string;
  containerNumber: string;
  truckNumber: string;
  items: { code: string; name: string; quantity: number }[];
}

interface RowLook {
  size: number;
  fill?: string;
  color?: string;
  bold?: boolean;
  /** Column 3 holds the description, which reads better from the left. */
  descriptionLeft?: boolean;
  wrap?: boolean;
}

const EDGE = { style: "thin" } as const;

function styleRow(row: Row, { size, fill, color, bold, descriptionLeft, wrap }: RowLook) {
  row.eachCell({ includeEmpty: true }, (cell, column) => {
    const isDescription = column === 3;
    if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    cell.font = { size, bold, ...(color ? { color: { argb: color } } : {}) };
    cell.alignment = {
      horizontal: descriptionLeft && isDescription ? "left" : "center",
      vertical: "middle",
      ...(wrap ? { wrapText: isDescription } : {}),
    };
    cell.border = { top: EDGE, bottom: EDGE, left: EDGE, right: EDGE };
  });
}

export async function downloadContainerPackingList(list: ContainerPackingList): Promise<void> {
  const { ExcelJS } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Container Items");
  sheet.columns = [
    { key: "no", width: 6 },
    { key: "bc", width: 20, hidden: true },
    { key: "desc", width: 70 },
    { key: "qty", width: 18 },
  ];

  const supplierRow = sheet.addRow([list.supplier, "", "", ""]);
  sheet.mergeCells("A1:D1");
  supplierRow.height = 28;
  styleRow(supplierRow, { size: 13, fill: XL.brand, color: XL.white, bold: true });

  const containerRow = sheet.addRow([`CONTAINER: ${list.containerNumber}`, "", "", `TRUCK: ${list.truckNumber}`]);
  sheet.mergeCells("A2:C2");
  containerRow.height = 22;
  styleRow(containerRow, { size: 11, fill: XL.brandTint, bold: true });

  const headings = sheet.addRow(["NO", "BARCODE", "DESCRIPTION", "Q'TY"]);
  styleRow(headings, { size: 10, fill: XL.ink, color: XL.white, bold: true, descriptionLeft: true });

  list.items.forEach((item, index) => {
    const row = sheet.addRow([index + 1, item.code, item.name, item.quantity]);
    styleRow(row, { size: 10, fill: index % 2 ? XL.panel : undefined, descriptionLeft: true, wrap: true });
  });
  sheet.views = [{ state: "frozen", xSplit: 0, ySplit: 3 }];

  const blob = new Blob([await workbook.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, exportFileName(`container ${list.containerNumber} no cost`, "xlsx"));
}
