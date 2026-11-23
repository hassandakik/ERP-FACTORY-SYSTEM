// Extracted from ./loading-status.ts
import ExcelJS from "exceljs";
import { toArrayBuffer } from "../../../../lib/bufferCompatibility";
import path from "path";
import fs from "fs";
import type { handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1 } from "./handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1";
import type { handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2 } from "./handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2";

export async function handleGetFactoryCustomerOrdersIdLoadingStatusExportStep3({
  order,
  orderId,
  rows,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1>>, { done: false }>,
  "order" | "orderId"
> &
  Pick<ReturnType<typeof handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2>, "rows">) {
  // ── ExcelJS ──
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Loading Status");
  const COL = 7; // now 7 columns (#, ArticleCode, Product, Requested, Loaded, Diff, Status)

  sheet.columns = [
    { key: "c1", width: 6 }, // #
    { key: "c2", width: 16 }, // Article Code
    { key: "c3", width: 32 }, // Product
    { key: "c4", width: 13 }, // Requested
    { key: "c5", width: 13 }, // Loaded
    { key: "c6", width: 11 }, // Diff
    { key: "c7", width: 20 }, // Status
  ];

  const DARK_BLUE = "FF1F3864";
  const WHITE = "FFFFFFFF";
  const LIGHT_GRAY = "FFF5F5F5";
  const GREEN_BG = "FFE8F5E9";
  const RED_BG = "FFFDECEA";
  const ORANGE_BG = "FFFFF3E0";
  const YELLOW_BG = "FFFFFDE7";

  const statusStyle: Record<string, { bg: string; fg: string }> = {
    LOADED: { bg: GREEN_BG, fg: "FF2E7D32" },
    OVERLOADED: { bg: RED_BG, fg: "FFC62828" },
    "LESS LOADED": { bg: ORANGE_BG, fg: "FFE65100" },
    "NOT REQUESTED": { bg: YELLOW_BG, fg: "FFF57F17" },
    "NOT LOADED": { bg: "FFEEEEEE", fg: "FF555555" },
  };

  const setFill = (cell: ExcelJS.Cell, argb: string) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
  };
  const merge = (r: number, c1: number, c2: number) => sheet.mergeCells(r, c1, r, c2);

  // Logo
  const logoRow = sheet.addRow([]);
  logoRow.height = 110;
  try {
    const lp = path.join(process.cwd(), "server", "hmd-logo.png");
    if (fs.existsSync(lp)) {
      const lid = workbook.addImage({ buffer: toArrayBuffer(fs.readFileSync(lp)), extension: "jpeg" });
      sheet.addImage(lid, { tl: { col: 0, row: 0 }, ext: { width: 180, height: 110 } });
    }
  } catch {
    // Failure here is non-fatal and the surrounding flow continues deliberately.
  }

  const r1 = sheet.addRow(["HMD INTERNATIONAL GROUP"]);
  r1.height = 26;
  r1.getCell(1).font = { bold: true, size: 16, color: { argb: DARK_BLUE } };
  r1.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  merge(r1.number, 1, COL);

  const r2 = sheet.addRow(["Loading Status Report"]);
  r2.height = 22;
  r2.getCell(1).font = { bold: true, size: 14, color: { argb: DARK_BLUE } };
  r2.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  merge(r2.number, 1, COL);

  sheet.addRow([]);

  const invoiceNum = order.invoiceNumber || `INV-${String(orderId).padStart(6, "0")}`;
  const dateStr = order.orderDate
    ? new Date(order.orderDate).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "2-digit" })
    : "-";

  const details = [
    ["Invoice No.", invoiceNum],
    ["Customer", order.customerName || "-"],
    ["Date", dateStr],
    ["Container", order.containerNumber || "-"],
  ];
  for (const [label, value] of details) {
    const dr = sheet.addRow(["", "", "", "", label, "", value]);
    dr.height = 20;
    dr.getCell(5).font = { bold: true, size: 11 };
    dr.getCell(5).alignment = { horizontal: "right" };
    dr.getCell(7).font = { size: 11 };
    merge(dr.number, 5, 6);
  }

  sheet.addRow([]);

  // Table header
  const hdr = sheet.addRow(["#", "Article Code", "Product", "Requested", "Loaded", "Diff", "Status"]);
  hdr.height = 24;
  hdr.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: WHITE }, size: 11 };
    setFill(cell, DARK_BLUE);
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: WHITE } },
      bottom: { style: "thin", color: { argb: WHITE } },
      left: { style: "thin", color: { argb: WHITE } },
      right: { style: "thin", color: { argb: WHITE } },
    };
  });

  // Data rows
  rows.forEach((row, idx) => {
    const style = statusStyle[row.status] || { bg: LIGHT_GRAY, fg: "FF000000" };
    const diffLabel = row.diff === 0 ? "0" : row.diff > 0 ? `+${row.diff}` : `${row.diff}`;
    const dr = sheet.addRow([
      idx + 1,
      row.articleCode,
      row.productName,
      row.requested,
      row.loaded,
      diffLabel,
      row.status,
    ]);
    dr.height = 20;
    dr.eachCell((cell) => {
      cell.font = { size: 11 };
    });
    if (idx % 2 === 1) dr.eachCell((cell) => setFill(cell, LIGHT_GRAY));
    // Status cell: always coloured
    const statusCell = dr.getCell(7);
    setFill(statusCell, style.bg);
    statusCell.font = { bold: true, size: 11, color: { argb: style.fg } };
    statusCell.alignment = { horizontal: "center" };
    // Diff cell: colour by positive/negative/zero
    const diffCell = dr.getCell(6);
    diffCell.alignment = { horizontal: "center" };
    if (row.diff > 0) diffCell.font = { bold: true, size: 11, color: { argb: "FFC62828" } };
    else if (row.diff < 0) diffCell.font = { bold: true, size: 11, color: { argb: "FFE65100" } };
    else diffCell.font = { bold: true, size: 11, color: { argb: "FF2E7D32" } };
    dr.getCell(1).alignment = { horizontal: "center" };
    dr.getCell(4).alignment = { horizontal: "right" };
    dr.getCell(5).alignment = { horizontal: "right" };
    dr.eachCell((cell) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFDDDDDD" } },
        bottom: { style: "thin", color: { argb: "FFDDDDDD" } },
        left: { style: "thin", color: { argb: "FFDDDDDD" } },
        right: { style: "thin", color: { argb: "FFDDDDDD" } },
      };
    });
  });

  // Totals row
  const totalLoaded = rows.reduce((s, r) => s + r.loaded, 0);
  const totalRequested = rows.reduce((s, r) => s + r.requested, 0);
  const totalDiff = totalLoaded - totalRequested;
  const totRow = sheet.addRow([
    "",
    "",
    "Totals",
    totalRequested,
    totalLoaded,
    totalDiff === 0 ? "0" : totalDiff > 0 ? `+${totalDiff}` : `${totalDiff}`,
    "",
  ]);
  totRow.height = 22;
  totRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11, color: { argb: WHITE } };
    setFill(cell, DARK_BLUE);
    cell.alignment = { horizontal: "right" };
  });
  totRow.getCell(3).alignment = { horizontal: "center" };
  totRow.getCell(6).alignment = { horizontal: "center" };

  // Legend
  sheet.addRow([]);
  const legendHdr = sheet.addRow(["Legend"]);
  legendHdr.getCell(1).font = { bold: true, size: 11 };
  const legend: [string, (typeof statusStyle)[string]][] = [
    ["LOADED — exact quantity matched", statusStyle["LOADED"]],
    ["OVERLOADED — more than requested", statusStyle["OVERLOADED"]],
    ["LESS LOADED — fewer than requested", statusStyle["LESS LOADED"]],
    ["NOT REQUESTED — not in proforma", statusStyle["NOT REQUESTED"]],
    ["NOT LOADED — requested but none loaded", statusStyle["NOT LOADED"]],
  ];
  for (const [label, st] of legend) {
    const lr = sheet.addRow(["", label]);
    setFill(lr.getCell(2), st.bg);
    lr.getCell(2).font = { size: 10, color: { argb: st.fg }, bold: true };
    lr.getCell(2).alignment = { horizontal: "left" };
    merge(lr.number, 2, COL);
  }
  return { workbook, DARK_BLUE, WHITE, LIGHT_GRAY, setFill };
}
