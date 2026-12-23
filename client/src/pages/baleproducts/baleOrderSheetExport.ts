import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { styleSpecializedWorkbook } from "@shared/universal-excel/specializedWorkbookStyle";
/**
 * Excel "Make Your Order" sheet builders for the BaleProducts page.
 *
 * Extracted from useBaleProductsModel.tsx during the god-file split so the
 * model hook stays under the repository size limit. These build the workbook
 * in memory and trigger the download; toasts stay with the calling hook.
 *
 * ExcelJS writes formula text verbatim into the sheet XML, where a leading "="
 * is invalid OOXML: Excel "repairs" such a file and drops the formulas. Write
 * formulas without it.
 */
import type { Cell as ExcelCell, FillPattern } from "exceljs";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { hmdLogoPath } from "./utils";
import type { BaleOrderSheetInput } from "./baleOrderSheetExportTypes";
import { writeNoPriceBaleOrderSheet } from "./baleOrderSheetExportNoPrice";
import { getAppDate } from "@/lib/queryClientGetAppDate";

export type { BaleOrderSheetInput } from "./baleOrderSheetExportTypes";

export async function downloadPricedBaleOrderSheet(
  options: BaleOrderSheetInput & { priceType: "selling" | "production" }
): Promise<{ priceHeader: string }> {
  const { priceType, products, categoryMap } = options;
  const ExcelJSModule = await import("exceljs");
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const priceHeader = priceType === "selling" ? "Selling Price" : "Production Price";
  const today = getAppDate();
  const fileName = exportFileName(
    priceType === "selling" ? "HMD order selling price" : "HMD order production price",
    "xlsx"
  );

  const C_NAVY = "FF00205B";
  const C_BLUE = "FF1F3A6B";
  const C_ACCENT = "FF2E75B6";
  const C_ALT_ROW = "FFDCE6F1";
  const C_WHITE = "FFFFFFFF";
  const C_BORDER = "FFBFBFBF";
  const C_MUTED = "FF888888";
  const C_ZERO = "FFBBBBBB";
  const C_TOTAL = "FFE8F0F8";
  const C_TOTAL_LABEL = "FF00205B";

  const wb = new ExcelJS.Workbook();
  wb.creator = "Dakzo Systems";
  const ws = wb.addWorksheet("Make Your Order");

  ws.columns = [
    { key: "num", width: 6 },
    { key: "article", width: 18, hidden: true },
    { key: "name", width: 42 },
    { key: "category", width: 22 },
    { key: "weight", width: 14 },
    { key: "price", width: 16 },
    { key: "bales", width: 12 },
    { key: "total", width: 18 },
  ];

  try {
    const logoRes = await fetch(hmdLogoPath);
    const logoBuffer = await logoRes.arrayBuffer();
    const imageId = wb.addImage({ buffer: logoBuffer, extension: "png" });
    ws.addImage(imageId, { tl: { col: 0, row: 0 }, ext: { width: 180, height: 72 } });
  } catch {
    /* logo fetch failed — skip */
  }

  const addHeaderRow = (
    text: string,
    height: number,
    font: { bold?: boolean; size?: number; color?: { argb: string } }
  ) => {
    const r = ws.addRow(["", "", text, "", "", "", "", ""]);
    r.height = height;
    const cell = r.getCell(3);
    cell.font = font;
    cell.alignment = { vertical: "middle", horizontal: "left" };
    ws.mergeCells(`C${r.number}:H${r.number}`);
    return r;
  };

  addHeaderRow("Dakzo Systems", 24, { bold: true, size: 16, color: { argb: C_NAVY } });
  addHeaderRow(`Make Your Order – ${priceHeader}`, 20, { bold: true, size: 12, color: { argb: C_ACCENT } });
  addHeaderRow(`Enter quantities in the "Bales" column`, 16, { size: 10, color: { argb: C_MUTED } });
  addHeaderRow(`Generated: ${today}`, 16, { size: 10, color: { argb: C_MUTED } });

  const spacer = ws.addRow(["", "", "", "", "", "", "", ""]);
  spacer.height = 6;
  ws.mergeCells(`A${spacer.number}:H${spacer.number}`);
  spacer.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: C_NAVY } };

  // ── Table header row 6 ───────────────────────────────────────────
  const hdrRow = ws.addRow([
    "#",
    "Article Code",
    "Name of Item",
    "Category",
    "Weight (kg)",
    priceHeader,
    "Bales",
    "Total",
  ]);
  hdrRow.height = 22;
  hdrRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C_BLUE } };
    cell.font = { bold: true, color: { argb: C_WHITE }, size: 11 };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: C_BLUE } },
      bottom: { style: "medium", color: { argb: C_NAVY } },
      left: { style: "thin", color: { argb: C_BLUE } },
      right: { style: "thin", color: { argb: C_BLUE } },
    };
  });

  // ── Data rows (start at row 7) ───────────────────────────────────
  const DATA_START = 7;
  products.forEach((p, i) => {
    const rawPrice = priceType === "selling" ? p.sellingPrice : p.productionPrice;
    const numPrice = rawPrice ? parseFloat(rawPrice) : 0;
    const categoryName = p.categoryId ? categoryMap.get(p.categoryId) || "" : "";
    const weight = p.weightPerBaleKg != null ? parseFloat(String(p.weightPerBaleKg)) : "";
    const rowNum = DATA_START + i;

    const row = ws.addRow([
      `#${i + 1}`,
      p.articleCode || "",
      p.name || "",
      categoryName,
      weight,
      numPrice,
      "", // Bales — blank for user input
      { formula: `F${rowNum}*G${rowNum}`, result: 0 }, // Total = Price × Bales
    ]);
    row.height = 18;

    const isAlt = i % 2 === 1;
    const rowFill: FillPattern | undefined = isAlt
      ? { type: "pattern", pattern: "solid", fgColor: { argb: C_ALT_ROW } }
      : undefined;

    row.eachCell((cell: ExcelCell, colNum: number) => {
      if (rowFill) cell.fill = rowFill;
      cell.font = { size: 10 };
      cell.border = { bottom: { style: "hair", color: { argb: C_BORDER } } };
      if (colNum === 1) cell.alignment = { horizontal: "center" };
      if (colNum === 5 || colNum === 6) cell.alignment = { horizontal: "right" };
      if (colNum === 7) cell.alignment = { horizontal: "center" };
      if (colNum === 8) cell.alignment = { horizontal: "right" };
    });

    const priceCell = row.getCell(6);
    priceCell.numFmt = excelNumberFormat("unit-price", { currencyCode: "USD" });
    if (numPrice === 0) priceCell.font = { size: 10, color: { argb: C_ZERO } };
    if (weight !== "") row.getCell(5).numFmt = excelNumberFormat("weight");

    // Total column format
    row.getCell(8).numFmt = excelNumberFormat("money", { currencyCode: "USD" });
  });

  // ── Total row ────────────────────────────────────────────────────
  const lastDataRow = DATA_START + products.length - 1;
  const totalRow = ws.addRow([
    "",
    "",
    "TOTAL ORDER",
    "",
    "",
    "",
    { formula: `SUM(G${DATA_START}:G${lastDataRow})`, result: 0 },
    { formula: `SUM(H${DATA_START}:H${lastDataRow})`, result: 0 },
  ]);
  totalRow.height = 22;
  const totalFill: FillPattern = { type: "pattern", pattern: "solid", fgColor: { argb: C_TOTAL } };
  totalRow.eachCell((cell: ExcelCell, _colNum: number) => {
    cell.fill = totalFill;
    cell.border = {
      top: { style: "medium", color: { argb: C_NAVY } },
      bottom: { style: "medium", color: { argb: C_NAVY } },
    };
  });
  const labelCell = totalRow.getCell(3);
  labelCell.font = { bold: true, size: 11, color: { argb: C_TOTAL_LABEL } };
  labelCell.alignment = { horizontal: "left", vertical: "middle" };
  ws.mergeCells(`C${totalRow.number}:F${totalRow.number}`);

  const balesTotal = totalRow.getCell(7);
  balesTotal.font = { bold: true, size: 12, color: { argb: C_NAVY } };
  balesTotal.numFmt = "#,##0";
  balesTotal.alignment = { horizontal: "center", vertical: "middle" };

  const grandTotal = totalRow.getCell(8);
  grandTotal.font = { bold: true, size: 12, color: { argb: C_NAVY } };
  grandTotal.numFmt = excelNumberFormat("money", { currencyCode: "USD" });
  grandTotal.alignment = { horizontal: "right", vertical: "middle" };

  // ── Freeze & auto-filter ─────────────────────────────────────────
  ws.views = [{ state: "frozen", xSplit: 0, ySplit: 6 }];
  ws.autoFilter = { from: "A6", to: `H${lastDataRow}` };

  // ── Download ─────────────────────────────────────────────────────
  // Customers edit these order sheets and return them; retain exact headings,
  // hidden references, validations and absolute row positions.
  styleSpecializedWorkbook(wb, {
    expectedSheetNames: ["Make Your Order"],
    sheets: [{ name: "Make Your Order", purpose: "import-template" }],
  });
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(blob, fileName);

  return { priceHeader };
}

export async function downloadNoPriceBaleOrderSheet(options: BaleOrderSheetInput): Promise<void> {
  const { products, categoryMap } = options;
  const ExcelJSModule = await import("exceljs");
  await writeNoPriceBaleOrderSheet({ products, categoryMap, ExcelJSModule });
}
