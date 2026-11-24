// Extracted from ./writeEntrySheetItemRows.ts
import ExcelJS from "exceljs";
import { colLetter } from "./dateHelpers";
import {
  AFTER_DATES,
  COL_COSTBAG,
  COL_GROUP,
  COL_ITEMCODE,
  COL_ITEMNAME,
  COL_OPENQTY,
  COL_ROWNUM,
  COLS_PER_DAY,
  FIXED_LEFT,
} from "./constants";

export function createEntrySheetWorksheet(wb: ExcelJS.Workbook, dayCount: number) {
  const ws = wb.addWorksheet("ENTRY");
  // FIXED_LEFT = 6: A=RowNum, B=Group, C=ItemName, D=Code, E=OpenQty, F=Cost/Bag
  const dayBase = FIXED_LEFT + 1; // = 7 — first Qty column for day 0
  const totalCols = FIXED_LEFT + dayCount * COLS_PER_DAY + AFTER_DATES;
  const closeQtyCol = dayBase + dayCount * COLS_PER_DAY;

  // ── Print / freeze / filter ──────────────────────────────────────────────────
  ws.pageSetup.orientation = "landscape";
  ws.pageSetup.fitToPage = true;
  ws.pageSetup.fitToWidth = 1;
  ws.pageSetup.fitToHeight = 0;
  ws.pageSetup.printTitlesRow = "1:3";
  ws.pageSetup.margins = { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };
  ws.views = [{ state: "frozen", xSplit: COL_ITEMCODE, ySplit: 3, activeCell: colLetter(dayBase) + "4" }];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: totalCols } };

  // ── Column widths ────────────────────────────────────────────────────────────
  ws.getColumn(COL_ROWNUM).width = 6; // A: Row#
  ws.getColumn(COL_GROUP).width = 16; // B: Group / category
  ws.getColumn(COL_ITEMNAME).width = 28; // C: Item Name
  ws.getColumn(COL_ITEMCODE).width = 14; // D: Item Code
  ws.getColumn(COL_OPENQTY).width = 10; // E: Opening Stock Qty
  ws.getColumn(COL_COSTBAG).width = 10; // F: Cost/Bag
  for (let d = 0; d < dayCount; d++) {
    const b = dayBase + d * COLS_PER_DAY;
    ws.getColumn(b).width = 8; // Qty
    ws.getColumn(b + 1).width = 9; // Sale Price
    ws.getColumn(b + 2).width = 9; // Profit/Bag
  }
  ws.getColumn(closeQtyCol).width = 11;
  ws.getColumn(closeQtyCol + 1).width = 12;
  ws.getColumn(closeQtyCol + 2).width = 14;
  return { ws, dayBase, totalCols, closeQtyCol };
}
