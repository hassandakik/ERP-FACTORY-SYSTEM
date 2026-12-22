/**
 * Stock PDF — branded Godown Summary report.
 *
 * Layout : A4, 2 columns (POS) — Particulars | Qty  [UOM]
 *          A4, 4 columns (cost) — Particulars | Qty  [UOM] | Avg Rate | Total Value
 *
 * IMPORTANT: In PDFKit ≥0.17, doc.page.maxY is a FUNCTION, not a number.
 * ensureSpace() always calls it as a function.
 */

import { pool } from "../db";
import { loadStockPdfRows, type StockPdfOptions } from "./loadStockPdfRows";
export type { StockPdfOptions } from "./loadStockPdfRows";
import { computeStockPdfTotalsAndTitles } from "./computeStockPdfTotalsAndTitles";
import { createStockPdfDocument, X_RIGHT } from "./createStockPdfDocument";
import { drawStockPdfGrandTotal, X_LEFT, CONTENT_W, CLR_WHITE, fmtQty, fmtAmt } from "./drawStockPdfGrandTotal";

// ── Brand colours ─────────────────────────────────────────────────────────────
const CLR_BRAND = "#0f172a"; // dark navy  — header bar + group rows
const CLR_MUTED = "#94a3b8"; // slate-400  — subtitle / meta text
const CLR_BODY = "#1e293b"; // slate-800  — item text
const CLR_ROW_ALT = "#f8fafc"; // slate-50   — alternating row stripe
const CLR_ROW_NEG = "#fff0f0"; // red tint   — negative qty
const CLR_SEP = "#b0bec8"; // slate-300+ — row divider (visible)
const CLR_NEG_TEXT = "#c2272d"; // red        — negative qty text

export interface StockPdfResult {
  buffer: Buffer;
  pageCount: number;
  rowCount: number;
}

// ── Main export ───────────────────────────────────────────────────────────────
const GROUP_H = 18;
const ITEM_H = 19;

export async function generateStockPdf(
  companyId: number,
  companyName: string,
  locationId?: number,
  locationName?: string,
  includeCost: boolean = false,
  stockGroupId?: number | null,
  options: StockPdfOptions = {}
): Promise<StockPdfResult> {
  // ── Fetch inventory ──────────────────────────────────────────────────────────
  const params: number[] = [companyId];
  let locationFilter = "";
  if (locationId) {
    params.push(locationId);
    locationFilter = "AND l.id = $" + params.length;
  }

  let groupFilter = "";
  if (stockGroupId === null) {
    // Explicitly requested the "Unassigned" pseudo-group (items with no stock group).
    groupFilter = "AND sg.id IS NULL";
  } else if (stockGroupId !== undefined) {
    params.push(stockGroupId);
    groupFilter = "AND sg.id = $" + params.length;
  }

  let categoryFilter = "";
  if (options.categoryId !== undefined && options.categoryId !== null) {
    params.push(options.categoryId);
    categoryFilter = "AND si.category_id = $" + params.length;
  }

  const result = await pool.query<{
    item_name: string;
    group_name: string | null;
    uom: string;
    quantity: string;
    average_rate: string | null;
    total_value: string | null;
  }>(
    `SELECT si.name AS item_name,
            sg.name AS group_name,
            si.uom,
            i.quantity,
            i.average_rate,
            i.total_value
     FROM inventory i
     JOIN stock_items si ON si.id = i.stock_item_id
     LEFT JOIN stock_groups sg ON sg.id = si.stock_group_id
     JOIN locations l ON l.id = i.location_id
     WHERE l.company_id = $1
       ${locationFilter}
       ${groupFilter}
       ${categoryFilter}
     ORDER BY LOWER(COALESCE(sg.name, 'zzzzz')), LOWER(si.name)`,
    params
  );

  const stockPdfRows = loadStockPdfRows(options, result);
  const { rows, grouped } = stockPdfRows;

  const stockPdfTotalsAndTitles = computeStockPdfTotalsAndTitles({ rows }, locationName, companyName, stockGroupId);
  const { grandTotalQty, grandTotalValue, uomFirst, dateStr, printedStr, mainTitle, subTitle, COL_UOM_W, COL_NUM_W } =
    stockPdfTotalsAndTitles;
  const stockPdfDocument = await createStockPdfDocument({ COL_UOM_W, COL_NUM_W }, includeCost);
  const { X_NUM, COL_RATE_W, COL_VAL_W, X_VAL, X_RATE, HEADER_BAR_H, META_H, COL_HDR_H, doc, pdfReady } =
    stockPdfDocument;

  let pageNum = 1;
  let rowIndex = 0; // used for alternating rows

  // ── Page-bottom helper ───────────────────────────────────────────────────────
  // PDFKit exposes maxY() as a method on the current page (height minus the
  // bottom margin), so the previous runtime fallbacks were unreachable.
  function pageBottom(): number {
    return doc.page.maxY();
  }

  function ensureSpace(need: number): void {
    if (doc.y + need > pageBottom()) doc.addPage();
  }

  // ── Page header ──────────────────────────────────────────────────────────────
  function drawPageHeader(): void {
    const PW = doc.page.width; // 595.28

    // ── Coloured top bar ──────────────────────────────────────────────────────
    doc.save();
    doc.rect(0, 0, PW, HEADER_BAR_H).fill(CLR_BRAND);
    doc.restore();

    // Company / location name — white bold centred
    doc.font("Helvetica-Bold").fontSize(16).fillColor(CLR_WHITE);
    doc.text(mainTitle, X_LEFT, 10, { width: CONTENT_W, align: "center", lineBreak: false });

    // Subtitle — muted, smaller
    doc.font("Helvetica").fontSize(9).fillColor(CLR_MUTED);
    doc.text(subTitle, X_LEFT, 30, { width: CONTENT_W - 80, align: "center", lineBreak: false });

    // Date — right side of the bar, same row as subtitle
    doc.font("Helvetica").fontSize(9).fillColor(CLR_MUTED);
    doc.text(dateStr, X_LEFT, 30, { width: CONTENT_W, align: "right", lineBreak: false });

    // ── Meta row (printed / page) ─────────────────────────────────────────────
    const metaY = HEADER_BAR_H + 4;
    doc.font("Helvetica").fontSize(7.5).fillColor("#888888");
    doc.text(`Printed: ${printedStr}`, X_LEFT, metaY, { lineBreak: false });
    doc.text(`Page ${pageNum}`, X_LEFT, metaY, { width: CONTENT_W, align: "right", lineBreak: false });

    // ── Column header row ─────────────────────────────────────────────────────
    const thY = metaY + META_H;
    doc.save();
    doc.rect(X_LEFT, thY, CONTENT_W, COL_HDR_H).fill("#f1f5f9");
    // top + bottom border
    doc.moveTo(X_LEFT, thY).lineTo(X_RIGHT, thY).strokeColor("#cbd5e1").lineWidth(1).stroke();
    doc
      .moveTo(X_LEFT, thY + COL_HDR_H)
      .lineTo(X_RIGHT, thY + COL_HDR_H)
      .strokeColor("#cbd5e1")
      .lineWidth(1)
      .stroke();
    doc.restore();

    doc.font("Helvetica-Bold").fontSize(8).fillColor("#64748b");

    // Particulars
    doc.text("PARTICULARS", X_LEFT + 4, thY + 7, { lineBreak: false });

    // Qty (number + uom together as one header label)
    const qtyHdrX = X_NUM - COL_NUM_W;
    const qtyHdrW = COL_NUM_W + 4 + COL_UOM_W;
    doc.text("QTY", qtyHdrX, thY + 7, { width: qtyHdrW, align: "right", lineBreak: false });

    if (includeCost) {
      doc.text("AVG RATE", X_RATE - COL_RATE_W, thY + 7, { width: COL_RATE_W, align: "right", lineBreak: false });
      doc.text("TOTAL VALUE", X_VAL - COL_VAL_W, thY + 7, { width: COL_VAL_W, align: "right", lineBreak: false });
    }

    doc.y = thY + COL_HDR_H + 2;
    doc.fillColor(CLR_BODY);
  }

  drawPageHeader();

  doc.on("pageAdded", () => {
    pageNum++;
    rowIndex = 0;
    drawPageHeader();
  });

  // ── Group + item rows ─────────────────────────────────────────────────────────

  const drawItems = (items: (typeof grouped)[number]["items"]) => {
    for (const item of items) {
      ensureSpace(ITEM_H);

      const iY = doc.y;
      const isNeg = item.qty < 0;
      const isBg = isNeg ? CLR_ROW_NEG : rowIndex % 2 === 1 ? CLR_ROW_ALT : CLR_WHITE;

      doc.save();
      doc.rect(X_LEFT, iY, CONTENT_W, ITEM_H).fill(isBg);
      // bottom separator
      doc
        .moveTo(X_LEFT, iY + ITEM_H)
        .lineTo(X_RIGHT, iY + ITEM_H)
        .strokeColor(CLR_SEP)
        .lineWidth(0.75)
        .stroke();
      doc.restore();

      const textColor = isNeg ? CLR_NEG_TEXT : CLR_BODY;

      // Item name
      doc
        .font(isNeg ? "Helvetica-Bold" : "Helvetica")
        .fontSize(9)
        .fillColor(textColor);
      doc.text(item.itemName, X_LEFT + 18, iY + 5, { lineBreak: false });

      // Qty number — bold, slightly larger
      doc
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .fillColor(isNeg ? CLR_NEG_TEXT : CLR_BRAND);
      doc.text(fmtQty(item.qty), X_NUM - COL_NUM_W, iY + 5, { width: COL_NUM_W, align: "right", lineBreak: false });

      // UOM — small gray label
      doc.font("Helvetica").fontSize(7.5).fillColor(CLR_MUTED);
      doc.text(item.uom, X_NUM + 4, iY + 7, { width: COL_UOM_W, lineBreak: false });

      if (includeCost) {
        doc.font("Helvetica").fontSize(9).fillColor(textColor);
        doc.text(fmtAmt(item.rate), X_RATE - COL_RATE_W, iY + 5, {
          width: COL_RATE_W,
          align: "right",
          lineBreak: false,
        });
        doc.text(fmtAmt(item.totalValue), X_VAL - COL_VAL_W, iY + 5, {
          width: COL_VAL_W,
          align: "right",
          lineBreak: false,
        });
      }

      doc.y = iY + ITEM_H;
      rowIndex++;
    }};
  for (const { groupName, items } of grouped) {
    const groupQty = items.reduce((s, r) => s + r.qty, 0);
    const groupValue = items.reduce((s, r) => s + r.totalValue, 0);
    const firstUom = items[0]?.uom || "BL";
    const isGroupNeg = groupQty < 0;

    ensureSpace(GROUP_H + ITEM_H);

    // ── Group header — dark brand row ─────────────────────────────────────────
    const gY = doc.y;
    doc.save();
    doc.rect(X_LEFT, gY, CONTENT_W, GROUP_H).fill(isGroupNeg ? CLR_NEG_TEXT : CLR_BRAND);
    doc.restore();

    doc.font("Helvetica-Bold").fontSize(9).fillColor(CLR_WHITE);
    doc.text(groupName, X_LEFT + 8, gY + 5, { lineBreak: false });

    // group qty number
    doc.text(fmtQty(groupQty), X_NUM - COL_NUM_W, gY + 5, { width: COL_NUM_W, align: "right", lineBreak: false });
    // group uom — muted
    doc.font("Helvetica").fontSize(8).fillColor(CLR_MUTED);
    doc.text(firstUom, X_NUM + 4, gY + 6, { width: COL_UOM_W, lineBreak: false });

    if (includeCost) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor(CLR_WHITE);
      doc.text(fmtAmt(groupValue), X_VAL - COL_VAL_W, gY + 5, { width: COL_VAL_W, align: "right", lineBreak: false });
    }

    doc.y = gY + GROUP_H;

    // ── Item rows ─────────────────────────────────────────────────────────────
    drawItems(items);
  }

  drawStockPdfGrandTotal(
    { doc, X_NUM, X_VAL, COL_VAL_W, grandTotalQty, COL_NUM_W, uomFirst, COL_UOM_W, grandTotalValue },
    ensureSpace,
    includeCost,
    pageBottom
  );
  const buffer = await pdfReady;

  return { buffer, pageCount: pageNum, rowCount: rows.length };
}
