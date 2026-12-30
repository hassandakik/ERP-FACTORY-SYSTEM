import { XL } from "@shared/reportColors";
import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { formatDate, toIsoLocalDate } from "@/lib/format";
import type { ExcelJS } from "@/lib/excelHelper";
import type { Location, OrderItem } from "./types";

type ExportStockTransferOrderWorkbookInput = {
  orderItems: OrderItem[];
  locations: Location[];
  destinationLocationId: number | null;
  transferDate: Date;
  companyName: string;
  includeCost: boolean;
};

type ExportStockTransferOrderWorkbookResult = {
  fileName: string;
  itemCount: number;
};

export async function exportStockTransferOrderWorkbook({
  orderItems,
  locations,
  destinationLocationId,
  transferDate,
  companyName,
  includeCost,
}: ExportStockTransferOrderWorkbookInput): Promise<ExportStockTransferOrderWorkbookResult> {
  const { ExcelJS, writeFile } = await import("@/lib/excelHelper");
  const destLocation = locations.find((location) => location.id === destinationLocationId);
  const exportDate = formatDate(transferDate);
  const resolveDestName = () => destLocation?.name || "";
  const destName = resolveDestName();
  const locationGroupMap = new Map<number, { locationName: string; items: OrderItem[] }>();
  for (const item of orderItems) {
    let group = locationGroupMap.get(item.sourceLocationId);
    if (!group) {
      group = { locationName: item.sourceLocationName, items: [] };
      locationGroupMap.set(item.sourceLocationId, group);
    }
    group.items.push(item);
  }
  const locationGroups = Array.from(locationGroupMap.entries()).map(([locationId, group]) => ({
    locationId,
    ...group,
  }));

  const numCols = includeCost ? 5 : 3;
  const lastColLetter = includeCost ? "E" : "C";
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Truck Trip");

  worksheet.pageSetup = {
    paperSize: 9,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  } as ExcelJS.PageSetup;

  const resolveIncludeCostWidth14 = () => (includeCost ? [{ width: 14 }, { width: 16 }] : []);
  worksheet.columns = [{ width: 46 }, { width: 20 }, { width: 14 }, ...resolveIncludeCostWidth14()];
  const OLIVE_BG = XL.success;
  const COL_HDR_BG = XL.successSoft;
  const SUB_BG = XL.successSoft;
  const WHITE = XL.white;
  const BLACK = XL.ink;
  const RED = XL.danger;

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: XL.faint } },
    left: { style: "thin", color: { argb: XL.faint } },
    bottom: { style: "thin", color: { argb: XL.faint } },
    right: { style: "thin", color: { argb: XL.faint } },
  };

  const applyBorder = (row: ExcelJS.Row, columns: number) => {
    for (let column = 1; column <= columns; column += 1) {
      row.getCell(column).border = thinBorder;
    }
  };

  const row1 = worksheet.addRow([companyName, ...Array(numCols - 1).fill("")]);
  row1.height = 42;
  worksheet.mergeCells(`A1:${lastColLetter}1`);
  const row1Cell1 = row1.getCell(1);
  row1Cell1.value = companyName;
  row1Cell1.font = { bold: true, size: 20, color: { argb: WHITE } };
  row1Cell1.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: OLIVE_BG },
  };
  row1Cell1.alignment = { horizontal: "center", vertical: "middle" };
  row1Cell1.border = thinBorder;
  const resolveTruckTripDestinationDest = () => [
    "TRUCK TRIP",
    "DESTINATION:",
    destName,
    ...(includeCost ? ["", ""] : []),
  ];
  const row2 = worksheet.addRow(resolveTruckTripDestinationDest());
  row2.height = 26;
  if (numCols > 3) worksheet.mergeCells("A2:A3");
  const row2Cell1 = row2.getCell(1);
  row2Cell1.font = { bold: true, size: 16 };
  row2Cell1.alignment = { horizontal: "center", vertical: "middle" };
  row2Cell1.border = thinBorder;
  const row2Cell2 = row2.getCell(2);
  row2Cell2.font = { bold: true, size: 12 };
  row2Cell2.alignment = { horizontal: "right", vertical: "middle" };
  row2Cell2.border = thinBorder;
  const row2Cell3 = row2.getCell(3);
  row2Cell3.font = { bold: true, size: 12 };
  row2Cell3.alignment = { horizontal: "center", vertical: "middle" };
  row2Cell3.border = thinBorder;
  if (includeCost) {
    row2.getCell(4).border = thinBorder;
    row2.getCell(5).border = thinBorder;
  }
  const resolveExportIncludeCost = () => ["", "DATE :", exportDate, ...(includeCost ? ["", ""] : [])];
  const row3 = worksheet.addRow(resolveExportIncludeCost());
  row3.height = 22;
  if (numCols === 3) row3.getCell(1).border = thinBorder;
  styleSubheading(row3, thinBorder, includeCost, numCols, worksheet);
  const resolveIncludeCostRateAmount = () => (includeCost ? ["Rate", "Amount"] : []);
  const columnHeaders = ["ITEM  NAME", "LOCATION", "Quantity", ...resolveIncludeCostRateAmount()];
  const row4 = worksheet.addRow(columnHeaders);
  styleColumnHeaders(row4, numCols, COL_HDR_BG, BLACK, thinBorder);

  for (const group of locationGroups) {
    writeGroupRows(group, includeCost, worksheet, applyBorder, numCols);
    const groupQuantity = group.items.reduce((sum, item) => sum + item.quantity, 0);
    const groupAmount = group.items.reduce((sum, item) => sum + item.quantity * item.rate, 0);
    const resolveIncludeCostGroupAmount = () => (includeCost ? ["", groupAmount] : []);
    const subtotalValues: (string | number)[] = [
      `TOTAL ${group.locationName.toUpperCase()}`,
      "",
      groupQuantity,
      ...resolveIncludeCostGroupAmount(),
    ];
    const subtotalRow = worksheet.addRow(subtotalValues);
    subtotalRow.height = 24;
    worksheet.mergeCells(`A${subtotalRow.number}:B${subtotalRow.number}`);
    for (let column = 1; column <= numCols; column += 1) {
      const cell = subtotalRow.getCell(column);
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: SUB_BG },
      };
      cell.font = { bold: true, size: 12, color: { argb: BLACK } };
      cell.border = thinBorder;
    }
    subtotalRow.getCell(1).alignment = {
      horizontal: "center",
      vertical: "middle",
    };
    subtotalRow.getCell(3).alignment = {
      horizontal: "center",
      vertical: "middle",
    };
    if (includeCost) {
      subtotalRow.getCell(5).numFmt = "#,##0.00";
      subtotalRow.getCell(5).alignment = {
        horizontal: "right",
        vertical: "middle",
      };
    }
  }
  const grandQuantity = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  const grandAmount = orderItems.reduce((sum, item) => sum + item.quantity * item.rate, 0);
  const resolveIncludeCostGrandAmount = () => (includeCost ? ["", grandAmount] : []);
  const grandValues: (string | number)[] = ["TOTAL", "", grandQuantity, ...resolveIncludeCostGrandAmount()];
  const grandRow = worksheet.addRow(grandValues);
  grandRow.height = 26;
  worksheet.mergeCells(`A${grandRow.number}:B${grandRow.number}`);
  for (let column = 1; column <= numCols; column += 1) {
    const cell = grandRow.getCell(column);
    cell.font = { bold: true, size: 14, color: { argb: RED } };
    cell.border = thinBorder;
  }
  grandRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  grandRow.getCell(3).alignment = { horizontal: "center", vertical: "middle" };
  if (includeCost) {
    grandRow.getCell(5).numFmt = "#,##0.00";
    grandRow.getCell(5).alignment = {
      horizontal: "right",
      vertical: "middle",
    };
  }

  const safeDestinationName = destName.replace(/[/\\?%*:|"<>]/g, "_");
  const fileName = `Truck_Trip_${safeDestinationName}_${toIsoLocalDate(transferDate)}.xlsx`;
  styleSpecializedWorkbook(workbook, {
    appearance: await optionalSpecializedExcelAppearance(),
    expectedSheetNames: ["Truck Trip"],
    sheets: [{ name: "Truck Trip", purpose: "report" }],
  });
  await writeFile(workbook, fileName);

  return { fileName, itemCount: orderItems.length };
}

function writeGroupRows(
  group: { locationName: string; items: OrderItem[]; locationId: number },
  includeCost: boolean,
  worksheet: ExcelJS.Worksheet,
  applyBorder: (row: ExcelJS.Row, columns: number) => void,
  numCols: 3 | 5
) {
  for (const item of group.items) {
    const values: (string | number)[] = [
      item.stockItemName,
      item.sourceLocationName,
      item.quantity,
      ...(includeCost ? [item.rate, item.quantity * item.rate] : []),
    ];
    const dataRow = worksheet.addRow(values);
    dataRow.height = 22;
    dataRow.getCell(1).font = { size: 12 };
    dataRow.getCell(1).alignment = { horizontal: "left", vertical: "middle" };
    dataRow.getCell(2).font = { size: 12 };
    dataRow.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
    dataRow.getCell(3).font = { size: 12 };
    dataRow.getCell(3).alignment = { horizontal: "center", vertical: "middle" };
    if (includeCost) {
      dataRow.getCell(4).font = { size: 12 };
      dataRow.getCell(4).numFmt = "#,##0.00";
      dataRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
      dataRow.getCell(5).font = { size: 12 };
      dataRow.getCell(5).numFmt = "#,##0.00";
      dataRow.getCell(5).alignment = { horizontal: "right", vertical: "middle" };
    }
    applyBorder(dataRow, numCols);
  }
}

function styleSubheading(
  row3: ExcelJS.Row,
  thinBorder: Partial<ExcelJS.Borders>,
  includeCost: boolean,
  numCols: 3 | 5,
  worksheet: ExcelJS.Worksheet
) {
  const row3Cell2 = row3.getCell(2);
  row3Cell2.font = { bold: true, size: 12 };
  row3Cell2.alignment = { horizontal: "right", vertical: "middle" };
  row3Cell2.border = thinBorder;
  const row3Cell3 = row3.getCell(3);
  row3Cell3.font = { bold: true, size: 12 };
  row3Cell3.alignment = { horizontal: "center", vertical: "middle" };
  row3Cell3.border = thinBorder;
  if (includeCost) {
    row3.getCell(4).border = thinBorder;
    row3.getCell(5).border = thinBorder;
  }
  if (numCols === 3) worksheet.mergeCells("A2:A3");
}

function styleColumnHeaders(
  row4: ExcelJS.Row,
  numCols: 3 | 5,
  COL_HDR_BG: string,
  BLACK: string,
  thinBorder: Partial<ExcelJS.Borders>
) {
  row4.height = 22;
  for (let column = 1; column <= numCols; column += 1) {
    const cell = row4.getCell(column);
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: COL_HDR_BG },
    };
    cell.font = { bold: true, size: 12, color: { argb: BLACK } };
    cell.alignment = {
      horizontal: column === 1 ? "left" : "center",
      vertical: "middle",
    };
    cell.border = thinBorder;
  }
}
