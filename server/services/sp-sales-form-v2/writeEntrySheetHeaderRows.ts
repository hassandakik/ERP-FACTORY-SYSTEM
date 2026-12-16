// Extracted from ./writeEntrySheetItemRows.ts
import ExcelJS from "exceljs";
import { ItemRow, SpSalesFormV2Params } from "./types";
import { fmtDate } from "./dateHelpers";
import { applyCell } from "./styleHelpers";
import {
  boldSm,
  BRIGHT_YLW,
  CLOSE_GRN,
  COL_COSTBAG,
  COL_GROUP,
  COL_ITEMCODE,
  COL_ITEMNAME,
  COL_OPENQTY,
  COL_ROWNUM,
  COLS_PER_DAY,
  ctr,
  DARK_BLUE,
  fill,
  GREEN_HDR,
  OPEN_BLUE,
  ORANGE_HDR,
  PURPLE_QTY,
  thin,
  TOTALS_ORG,
  wFont,
  YELLOW_GRP,
} from "./constants";
import type { createEntrySheetWorksheet } from "./createEntrySheetWorksheet";
import { defined } from "@shared/defined";

// ── Pre-compute row layout ───────────────────────────────────────────────────
interface GroupBound {
  groupName: string;
  items: ItemRow[];
  firstRow: number;
  lastRow: number;
  subtotalRow: number;
}

export function writeEntrySheetHeaderRows(
  {
    ws,
    totalCols,
    dayBase,
    closeQtyCol,
  }: Pick<ReturnType<typeof createEntrySheetWorksheet>, "ws" | "totalCols" | "dayBase" | "closeQtyCol">,
  groupOrderedNames: string[],
  groupedItems: Map<string, ItemRow[]>,
  params: SpSalesFormV2Params,
  dayCount: number,
  dates: string[]
) {
  const groupBounds: GroupBound[] = [];
  const subtotalRowNums: number[] = [];
  let nextRow = 4;

  for (const gName of groupOrderedNames) {
    const gItems = defined(groupedItems.get(gName), `entry sheet group ${gName}`);
    const firstRow = nextRow;
    nextRow += gItems.length;
    const lastRow = nextRow - 1;
    const subtotalRow = nextRow;
    subtotalRowNums.push(subtotalRow);
    groupBounds.push({ groupName: gName, items: gItems, firstRow, lastRow, subtotalRow });
    nextRow++;
  }
  const totalRowNum = nextRow;

  // Cash / payments layout (2 blank gap after TOTAL)
  const cashHdrRow = totalRowNum + 2;
  const cashSubHdrRow = cashHdrRow + 1;
  const openCashRow = cashSubHdrRow + 1;
  const depositRow = openCashRow + 1;
  const receiptRow = depositRow + 1;
  const paymentsHdrRow = receiptRow + 2;

  // ════════ Row 1 — Title ════════════════════════════════════════════════════
  ws.mergeCells(1, 1, 1, Math.min(totalCols, 30));
  const titleCell = ws.getCell(1, 1);
  const loc = params.locationName || "All Locations";
  const sup = params.supplierName || "";
  titleCell.value = `${sup}${sup ? " — " : ""}Sales Form  |  ${loc}  |  ${params.fromDate} to ${params.toDate}`;
  titleCell.fill = fill(DARK_BLUE);
  titleCell.font = wFont(12);
  titleCell.alignment = ctr;
  ws.getRow(1).height = 24;

  // ════════ Row 2 — Group headers ════════════════════════════════════════════
  ws.getRow(2).height = 15;
  ws.mergeCells(2, COL_ROWNUM, 2, COL_ITEMCODE); // A-D: Item (incl. Group column)
  applyCell(ws, 2, COL_ROWNUM, "Item", fill(DARK_BLUE), wFont(), ctr);
  ws.mergeCells(2, COL_OPENQTY, 2, COL_COSTBAG); // E-F: Opening Stock
  applyCell(ws, 2, COL_OPENQTY, "Opening Stock", fill(OPEN_BLUE), boldSm, ctr);
  for (let d = 0; d < dayCount; d++) {
    const b = dayBase + d * COLS_PER_DAY;
    ws.mergeCells(2, b, 2, b + 2);
    applyCell(ws, 2, b, fmtDate(dates[d]), d % 2 === 0 ? fill(GREEN_HDR) : fill(ORANGE_HDR), wFont(9), ctr);
  }
  ws.mergeCells(2, closeQtyCol, 2, closeQtyCol + 1);
  applyCell(ws, 2, closeQtyCol, "Closing Stock", fill(CLOSE_GRN), boldSm, ctr);
  applyCell(ws, 2, closeQtyCol + 2, "Avg/Mo", fill(TOTALS_ORG), boldSm, ctr);

  // ════════ Row 3 — Sub-headers ═══════════════════════════════════════════════
  ws.getRow(3).height = 14;
  const hdr3: Array<{ col: number; label: string; f?: ExcelJS.Fill }> = [
    { col: COL_ROWNUM, label: "#", f: fill(DARK_BLUE) },
    { col: COL_GROUP, label: "Group", f: fill(YELLOW_GRP) }, // Group/category column — yellow
    { col: COL_ITEMNAME, label: "Item Name", f: fill(DARK_BLUE) },
    { col: COL_ITEMCODE, label: "Item Code", f: fill(DARK_BLUE) },
    { col: COL_OPENQTY, label: "Open Qty", f: fill(OPEN_BLUE) },
    { col: COL_COSTBAG, label: "Cost / Bag", f: fill(OPEN_BLUE) },
  ];
  for (let d = 0; d < dayCount; d++) {
    const b = dayBase + d * COLS_PER_DAY;
    const df = d % 2 === 0 ? fill(GREEN_HDR) : fill(ORANGE_HDR);
    hdr3.push({ col: b, label: "Qty", f: fill(PURPLE_QTY) });
    hdr3.push({ col: b + 1, label: "Sale Price", f: fill(BRIGHT_YLW) });
    hdr3.push({ col: b + 2, label: "Profit/Bag", f: df });
  }
  hdr3.push({ col: closeQtyCol, label: "Close Qty", f: fill(CLOSE_GRN) });
  hdr3.push({ col: closeQtyCol + 1, label: "Close Value", f: fill(CLOSE_GRN) });
  hdr3.push({ col: closeQtyCol + 2, label: "Avg Mo. Sales", f: fill(TOTALS_ORG) });
  for (const h of hdr3) {
    const c = ws.getCell(3, h.col);
    c.value = h.label;
    c.font = [1, 2, 3].includes(h.col) ? wFont(9) : boldSm;
    c.alignment = ctr;
    c.border = thin;
    if (h.f) c.fill = h.f;
  }
  return {
    groupBounds,
    subtotalRowNums,
    totalRowNum,
    cashHdrRow,
    cashSubHdrRow,
    openCashRow,
    depositRow,
    receiptRow,
    paymentsHdrRow,
  };
}
