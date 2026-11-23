// Extracted from ./groundScanExport.ts
import * as XLSX from "@/lib/excelHelper";
import type { Cell, Row } from "exceljs";
import type { useGroundScanState } from "./useGroundScanState";
import type { exportGroundScanWorkbookStep1 } from "./exportGroundScanWorkbookStep1";

export function exportGroundScanWorkbookStep2(
  {
    systemBales,
    scannedBales,
    missingBales,
    extraBales,
    summaryArticles,
    totalSystemWt,
    totalWeight,
    totalMissingWt,
  }: Pick<
    Awaited<ReturnType<typeof exportGroundScanWorkbookStep1>>,
    | "systemBales"
    | "scannedBales"
    | "missingBales"
    | "extraBales"
    | "summaryArticles"
    | "totalSystemWt"
    | "totalWeight"
    | "totalMissingWt"
  >,
  selectedLocationId: {
    selectedLocationId: ReturnType<typeof useGroundScanState>["selectedLocationId"];
    stockLocations: ReturnType<typeof useGroundScanState>["stockLocations"];
  }["selectedLocationId"],
  stockLocations: {
    selectedLocationId: ReturnType<typeof useGroundScanState>["selectedLocationId"];
    stockLocations: ReturnType<typeof useGroundScanState>["stockLocations"];
  }["stockLocations"]
) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const timeStr = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  const { ExcelJS } = XLSX;
  const wb = new ExcelJS.Workbook();
  wb.creator = "HMD ERP";
  wb.created = new Date();

  const NAVY = "FF1B2A4A";
  const BLUE = "FF2D5A8E";
  const GREEN = "FF1A7A3C";
  const LGREEN = "FFD4EDDA";
  const RED = "FFC0392B";
  const LRED = "FFFCE8E8";
  const AMBER = "FFB7860B";
  const LAMBER = "FFFEF3CD";
  const GRAY = "FF6C757D";
  const LGRAY = "FFF5F7FA";
  const WHITE = "FFFFFFFF";
  const BLACK = "FF1A1A1A";
  const TOTALBG = "FFE8F0F8";

  const solidFill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
  const thinBorder = { style: "thin" as const, color: { argb: "FFD0D7E0" } };
  const allBorders = { top: thinBorder, left: thinBorder, bottom: thinBorder, right: thinBorder };

  const styleHeader = (row: Row, bgArgb: string) => {
    row.font = { bold: true, color: { argb: WHITE }, size: 10, name: "Calibri" };
    row.fill = solidFill(bgArgb);
    row.alignment = { vertical: "middle" as const, horizontal: "center" as const, wrapText: false };
    row.height = 22;
    row.eachCell((cell: Cell) => {
      cell.border = allBorders;
    });
  };

  const styleDataRow = (row: Row, even: boolean, highlight?: { argb: string }) => {
    const bg = highlight ? highlight.argb : even ? LGRAY : WHITE;
    row.fill = solidFill(bg);
    row.font = { size: 10, name: "Calibri", color: { argb: BLACK } };
    row.height = 18;
    row.eachCell({ includeEmpty: true }, (cell: Cell) => {
      cell.border = allBorders;
    });
  };

  const styleTotals = (row: Row) => {
    row.fill = solidFill(TOTALBG);
    row.font = { bold: true, size: 10, name: "Calibri", color: { argb: NAVY } };
    row.height = 20;
    row.eachCell({ includeEmpty: true }, (cell: Cell) => {
      cell.border = {
        ...allBorders,
        top: { style: "medium" as const, color: { argb: NAVY } },
        bottom: { style: "medium" as const, color: { argb: NAVY } },
      };
    });
  };

  // ══ Sheet 1 — Summary ══════════════════════════════════════════════════
  const ws1 = wb.addWorksheet("Summary");
  ws1.columns = [
    { key: "a", width: 18 },
    { key: "b", width: 34 },
    { key: "c", width: 14 },
    { key: "d", width: 17 },
    { key: "e", width: 14 },
    { key: "f", width: 17 },
    { key: "g", width: 14 },
    { key: "h", width: 17 },
  ];

  const locationLabel =
    selectedLocationId !== "all"
      ? (stockLocations?.find((l) => String(l.id) === selectedLocationId)?.name ?? `Location ${selectedLocationId}`)
      : "All Locations";

  ws1.addRow([`Ground Stock Verification Report — ${locationLabel}`]);
  const titleRow = ws1.lastRow!;
  titleRow.height = 30;
  titleRow.getCell(1).font = { bold: true, size: 16, name: "Calibri", color: { argb: NAVY } };
  titleRow.getCell(1).alignment = { vertical: "middle" };
  ws1.mergeCells("A1:H1");

  ws1.addRow([`Date: ${dateStr}   Time: ${timeStr}   |   Location: ${locationLabel}`]);
  const subRow = ws1.lastRow!;
  subRow.height = 16;
  subRow.getCell(1).font = { size: 10, name: "Calibri", color: { argb: GRAY } };
  subRow.getCell(1).alignment = { vertical: "middle" };
  ws1.mergeCells("A2:H2");

  ws1.addRow([]);

  const stats = [
    { label: "Available System Stock", value: systemBales.length, color: BLUE },
    { label: "Recorded Ground Scans", value: scannedBales.length, color: GREEN },
    { label: "Missing Bales", value: missingBales.length, color: missingBales.length > 0 ? RED : GRAY },
    { label: "Extra Bales", value: extraBales.length, color: extraBales.length > 0 ? AMBER : GRAY },
  ];
  const statLabelRow = ws1.addRow([]);
  statLabelRow.height = 18;
  stats.forEach((s, i) => {
    const cell = statLabelRow.getCell(i * 2 + 1);
    cell.value = s.label;
    cell.font = { bold: true, size: 9, color: { argb: WHITE }, name: "Calibri" };
    cell.fill = solidFill(s.color);
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = allBorders;
    if (i < 3) ws1.mergeCells(statLabelRow.number, i * 2 + 1, statLabelRow.number, i * 2 + 2);
    else ws1.mergeCells(statLabelRow.number, 7, statLabelRow.number, 8);
  });
  const statValueRow = ws1.addRow([]);
  statValueRow.height = 26;
  stats.forEach((s, i) => {
    const cell = statValueRow.getCell(i * 2 + 1);
    cell.value = s.value;
    cell.font = { bold: true, size: 18, color: { argb: s.color }, name: "Calibri" };
    cell.fill = solidFill(WHITE);
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = allBorders;
    if (i < 3) ws1.mergeCells(statValueRow.number, i * 2 + 1, statValueRow.number, i * 2 + 2);
    else ws1.mergeCells(statValueRow.number, 7, statValueRow.number, 8);
  });

  ws1.addRow([]);

  const artHdrRow = ws1.addRow([
    "Article Code",
    "Product Name",
    "System Qty",
    "System Wt (kg)",
    "Scanned Qty",
    "Scanned Wt (kg)",
    "Missing Qty",
    "Missing Wt (kg)",
  ]);
  styleHeader(artHdrRow, NAVY);
  artHdrRow.eachCell((cell, col) => {
    if (col >= 3) cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  summaryArticles.forEach((r, idx) => {
    const hasMissing = r.missingQty > 0;
    const dataRow = ws1.addRow([
      r.articleCode,
      r.productName,
      r.systemQty,
      +r.systemWt.toFixed(3),
      r.scannedQty,
      +r.scannedWt.toFixed(3),
      r.missingQty,
      +r.missingWt.toFixed(3),
    ]);
    styleDataRow(dataRow, idx % 2 === 0, hasMissing ? { argb: LRED } : undefined);
    [3, 4, 5, 6, 7, 8].forEach((col) => {
      const cell = dataRow.getCell(col);
      cell.alignment = { horizontal: "right", vertical: "middle" };
      if (col % 2 === 0) cell.numFmt = "#,##0.000";
    });
    if (hasMissing) {
      dataRow.getCell(7).font = { bold: true, color: { argb: RED }, size: 10, name: "Calibri" };
      dataRow.getCell(8).font = { bold: true, color: { argb: RED }, size: 10, name: "Calibri" };
    }
  });

  const totalsRow = ws1.addRow([
    "TOTAL",
    "",
    systemBales.length,
    +totalSystemWt.toFixed(3),
    scannedBales.length,
    +totalWeight.toFixed(3),
    missingBales.length,
    +totalMissingWt.toFixed(3),
  ]);
  styleTotals(totalsRow);
  [3, 4, 5, 6, 7, 8].forEach((col) => {
    const cell = totalsRow.getCell(col);
    cell.alignment = { horizontal: "right", vertical: "middle" };
    if (col % 2 === 0) cell.numFmt = "#,##0.000";
  });
  if (missingBales.length > 0) {
    totalsRow.getCell(7).font = { bold: true, color: { argb: RED }, size: 10, name: "Calibri" };
    totalsRow.getCell(8).font = { bold: true, color: { argb: RED }, size: 10, name: "Calibri" };
  }
  ws1.views = [{ state: "frozen", xSplit: 0, ySplit: 7 }];
  return {
    dateStr,
    wb,
    BLUE,
    GREEN,
    LGREEN,
    RED,
    LRED,
    AMBER,
    LAMBER,
    GRAY,
    BLACK,
    solidFill,
    styleHeader,
    styleDataRow,
    styleTotals,
  };
}
