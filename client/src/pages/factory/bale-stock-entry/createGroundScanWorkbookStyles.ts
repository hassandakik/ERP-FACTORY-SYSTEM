// Extracted from ./groundScanExport.ts
import { XL } from "@shared/reportColors";
import type { Cell, Row, Worksheet } from "exceljs";
import type { useGroundScanState } from "./useGroundScanState";
import type { fetchGroundScanComparison } from "./fetchGroundScanComparison";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

function addReportHeading(
  sheet: Worksheet,
  locationLabel: string,
  { dateStr, timeStr }: { dateStr: string; timeStr: string },
  { NAVY, GRAY }: { NAVY: string; GRAY: string }
) {
  const titleRow = sheet.addRow([
    factoryProductionText("factory-production.groundStockVerificationReport", { locationLabel: String(locationLabel) }),
  ]);
  titleRow.height = 30;
  titleRow.getCell(1).font = { bold: true, size: 16, name: "Calibri", color: { argb: NAVY } };
  titleRow.getCell(1).alignment = { vertical: "middle" };
  sheet.mergeCells("A1:H1");

  const subRow = sheet.addRow([
    factoryProductionText("factory-production.dateTimeLocation", {
      dateStr: String(dateStr),
      timeStr: String(timeStr),
      locationLabel: String(locationLabel),
    }),
  ]);
  subRow.height = 16;
  subRow.getCell(1).font = { size: 10, name: "Calibri", color: { argb: GRAY } };
  subRow.getCell(1).alignment = { vertical: "middle" };
  sheet.mergeCells("A2:H2");
}

type StatColor = "BLUE" | "GREEN" | "RED" | "AMBER" | "GRAY";

/** The four coloured counters at the top of the summary sheet; a zero problem count is shown in grey. */
function groundScanStats(
  counts: Record<"system" | "scanned" | "missing" | "extra", number>,
  { BLUE, GREEN, RED, AMBER, GRAY }: Record<StatColor, string>
) {
  return [
    { label: factoryProductionText("factory-production.availableSystemStock"), value: counts.system, color: BLUE },
    {
      label: factoryProductionText("factory-production.recordedGroundScans"),
      value: counts.scanned,
      color: GREEN,
    },
    {
      label: factoryProductionText("factory-production.missingBales"),
      value: counts.missing,
      color: counts.missing > 0 ? RED : GRAY,
    },
    {
      label: factoryProductionText("factory-production.extraBales"),
      value: counts.extra,
      color: counts.extra > 0 ? AMBER : GRAY,
    },
  ];
}

export async function createGroundScanWorkbookStyles(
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
    Awaited<ReturnType<typeof fetchGroundScanComparison>>,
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
  const dateStr = getAppDate();
  const timeStr = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  const { ExcelJS } = await import("@/lib/excelHelper");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Dakzo Systems ERP";
  wb.created = new Date();

  const NAVY = XL.brand;
  const BLUE = XL.brandMid;
  const GREEN = XL.success;
  const LGREEN = XL.successSoft;
  const RED = XL.danger;
  const LRED = XL.dangerSoft;
  const AMBER = XL.warning;
  const LAMBER = XL.warningSoft;
  const GRAY = XL.muted;
  const LGRAY = XL.panel;
  const WHITE = XL.white;
  const BLACK = XL.ink;
  const TOTALBG = XL.brandSoft;

  const solidFill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
  const thinBorder = { style: "thin" as const, color: { argb: XL.line } };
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
      ? (stockLocations?.find((l) => String(l.id) === selectedLocationId)?.name ??
        factoryProductionText("factory-production.location2", { selectedLocationId }))
      : factoryProductionText("factory-production.allLocations2");

  addReportHeading(ws1, locationLabel, { dateStr, timeStr }, { NAVY, GRAY });

  ws1.addRow([]);

  const stats = groundScanStats(
    {
      system: systemBales.length,
      scanned: scannedBales.length,
      missing: missingBales.length,
      extra: extraBales.length,
    },
    { BLUE, GREEN, RED, AMBER, GRAY }
  );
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
    factoryProductionText("factory-production.articleCode"),
    factoryProductionText("factory-production.productName"),
    factoryProductionText("factory-production.systemQty"),
    factoryProductionText("factory-production.systemWtKg"),
    factoryProductionText("factory-production.scannedQty"),
    factoryProductionText("factory-production.scannedWtKg"),
    factoryProductionText("factory-production.missingQty"),
    factoryProductionText("factory-production.missingWtKg"),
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
