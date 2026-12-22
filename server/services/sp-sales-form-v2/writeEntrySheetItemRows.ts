// Extracted from ./buildEntrySheet.ts to keep that module under the source-size cap.
import ExcelJS from "exceljs";
import { ItemRow, SpSalesFormV2Params } from "./types";
import { colLetter } from "./dateHelpers";
import { r2, r4, setCellNum, setCellVal } from "./styleHelpers";
import {
  ALT_ROW,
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
  fill,
  leftAl,
  MONEY_FMT,
  normSm,
  OPEN_BLUE,
  PURPLE_QTY,
  QTY_FMT,
  right,
  thin,
  TOTALS_ORG,
  WHITE,
  YELLOW_GRP,
} from "./constants";
import { layoutEntrySheet } from "./layoutEntrySheet";

export function writeEntrySheetItemRows(
  wb: ExcelJS.Workbook,
  items: ItemRow[],
  dates: string[],
  dayCount: number,
  params: SpSalesFormV2Params
) {
  const layoutEntrySheetResult = layoutEntrySheet(wb, dayCount, items, params, dates);
  const {
    ws,
    dayBase,
    totalCols,
    closeQtyCol,
    groupBounds,
    subtotalRowNums,
    totalRowNum,
    cashHdrRow,
    cashSubHdrRow,
    openCashRow,
    depositRow,
    receiptRow,
    paymentsHdrRow,
  } = layoutEntrySheetResult;

  // ════════ Item rows + group subtotals ═══════════════════════════════════════
  let itemCounter = 0;

  for (const gb of groupBounds) {
    // ── Item rows ──────────────────────────────────────────────────────────────
    gb.items.forEach((item, gIdx) => {
      const r = gb.firstRow + gIdx;
      const altFl = itemCounter % 2 === 1 ? fill(ALT_ROW) : undefined;
      itemCounter++;
      ws.getRow(r).height = 14;

      // A: Row number (locked)
      setCellVal(ws, r, COL_ROWNUM, itemCounter, boldSm, altFl ?? fill(WHITE), right);
      ws.getCell(r, COL_ROWNUM).protection = { locked: true };

      // B: Group / category (locked) — yellow fill
      setCellVal(ws, r, COL_GROUP, item.groupName || "(Ungrouped)", boldSm, fill(YELLOW_GRP), leftAl);
      ws.getCell(r, COL_GROUP).protection = { locked: true };

      // C: Item Name (locked)
      setCellVal(ws, r, COL_ITEMNAME, item.itemName, normSm, altFl, leftAl);
      ws.getCell(r, COL_ITEMNAME).protection = { locked: true };

      // D: Item Code (locked)
      setCellVal(ws, r, COL_ITEMCODE, item.itemCode, normSm, altFl, leftAl);
      ws.getCell(r, COL_ITEMCODE).protection = { locked: true };
      // E: Opening Stock Qty (locked, no dollar sign)
      const resolveCellNumWsCol = () => setCellNum(ws, r, COL_OPENQTY, item.openQty ? Math.round(item.openQty) : null, altFl ?? fill(OPEN_BLUE), QTY_FMT);
      resolveCellNumWsCol();
      ws.getCell(r, COL_OPENQTY).protection = { locked: true };

      // F: Cost/Bag (locked, dollar sign, whole dollars)
      setCellNum(ws, r, COL_COSTBAG, r4(item.openRate) || null, altFl ?? fill(OPEN_BLUE), MONEY_FMT);
      ws.getCell(r, COL_COSTBAG).protection = { locked: true };

      // Build list of qty cell addresses for closing-qty and avg formulas
      // Day base = 7, so day-0 Qty = G, day-1 Qty = J, day-2 Qty = M, …
      const qtyCellRefs = Array.from({ length: dayCount }, (_, d) => `${colLetter(dayBase + d * COLS_PER_DAY)}${r}`);
      // Daily blocks
      for (let d = 0; d < dayCount; d++) {
        const b = dayBase + d * COLS_PER_DAY;
        const ds = item.salesByDate.get(dates[d]);
        const resolveQtyVal = () => ds && ds.qty > 0 ? Math.round(ds.qty) : null;
        const qtyVal = resolveQtyVal();
        // The shop's configured per-unit deduction reduces the amount
        // attributable to the supplier. Keep the visible sale price and
        // profit consistent with the net total shown in the sheet.
        const resolveNetSales = () => ds ? ds.totalSales - (ds.totalDeduction ?? 0) : 0;
        const netSales = resolveNetSales();
        const priceVal = ds && ds.qty > 0 ? r4(netSales / ds.qty) : null;
        const profitVal = ds && ds.qty > 0 ? r4((netSales - ds.totalCost) / ds.qty) : null;
        const qL = colLetter(b),
          pL = colLetter(b + 1);
        // Qty — UNLOCKED, no $ sign
        const qC = ws.getCell(r, b);
        qC.value = qtyVal;
        qC.numFmt = QTY_FMT;
        qC.font = normSm;
        qC.alignment = right;
        qC.border = thin;
        qC.fill = fill(PURPLE_QTY);
        qC.protection = { locked: false };

        // Sale Price — UNLOCKED, $ sign, whole dollars
        const pC = ws.getCell(r, b + 1);
        pC.value = priceVal;
        pC.numFmt = MONEY_FMT;
        pC.font = normSm;
        pC.alignment = right;
        pC.border = thin;
        pC.fill = fill(BRIGHT_YLW);
        pC.protection = { locked: false };

        // Profit/Bag — formula, locked, $ sign, whole dollars
        // =IF(OR(QtyCell="",PriceCell=""),0,PriceCell-$F{r})  ← returns 0 (not "") so SUMPRODUCT works
        const prC = ws.getCell(r, b + 2);
        prC.value = {
          formula: `IF(OR(${qL}${r}="",${pL}${r}=""),0,${pL}${r}-${colLetter(COL_COSTBAG)}${r})`,
          result: profitVal ?? 0,
        } as ExcelJS.CellValue;
        prC.numFmt = MONEY_FMT;
        prC.font = normSm;
        prC.alignment = right;
        prC.border = thin;
        prC.protection = { locked: true };
      }

      // Closing Qty — formula =IF(E{r}="",0,E{r})-SUM(qty refs) ← E = Opening Qty (IF-guarded); can go negative
      const openQtyL = colLetter(COL_OPENQTY);
      const cqC = ws.getCell(r, closeQtyCol);
      cqC.value = {
        formula: `IF(${openQtyL}${r}="",0,${openQtyL}${r})-SUM(${qtyCellRefs.join(",")})`,
        result: Math.round(item.closeQty),
      } as ExcelJS.CellValue;
      cqC.numFmt = QTY_FMT;
      cqC.font = normSm;
      cqC.alignment = right;
      cqC.border = thin;
      cqC.fill = fill(CLOSE_GRN);
      cqC.protection = { locked: true };

      // Closing Value — formula =CloseQtyCell * $F{r}  ← $F = Cost/Bag (col 6)
      const cvC = ws.getCell(r, closeQtyCol + 1);
      cvC.value = {
        formula: `${colLetter(closeQtyCol)}${r}*${colLetter(COL_COSTBAG)}${r}`,
        result: r2(item.closeValue) || 0,
      } as ExcelJS.CellValue;
      cvC.numFmt = MONEY_FMT;
      cvC.font = normSm;
      cvC.alignment = right;
      cvC.border = thin;
      cvC.fill = fill(CLOSE_GRN);
      cvC.protection = { locked: true };

      // Avg Monthly — live formula so it recalculates when user types daily Qty
      // =ROUND(SUM(all daily Qty cells)*30/dayCount,0) → whole units, auto-recalcs
      const avgC = ws.getCell(r, closeQtyCol + 2);
      avgC.value = {
        formula: `ROUND(SUM(${qtyCellRefs.join(",")})*30/${dayCount},0)`,
        result: Math.round(item.avgMonthlyQty),
      } as ExcelJS.CellValue;
      avgC.numFmt = QTY_FMT;
      avgC.font = normSm;
      avgC.alignment = right;
      avgC.border = thin;
      avgC.fill = fill(TOTALS_ORG);
      avgC.protection = { locked: true };
    });

    // ── Group subtotal row ─────────────────────────────────────────────────────
    const stRow = gb.subtotalRow;
    ws.getRow(stRow).height = 14;

    // Style every cell in the subtotal row first, then merge A-D
    for (let col = 1; col <= totalCols; col++) {
      const c = ws.getCell(stRow, col);
      c.fill = fill(YELLOW_GRP);
      c.font = boldSm;
      c.border = thin;
      c.alignment = right;
      c.protection = { locked: true };
    }
    ws.mergeCells(stRow, COL_ROWNUM, stRow, COL_ITEMCODE); // A-D (incl. Group column)
    const stLabel = ws.getCell(stRow, COL_ROWNUM);
    stLabel.value = gb.groupName;
    stLabel.fill = fill(YELLOW_GRP);
    stLabel.font = { ...boldSm, color: { argb: "FF333333" } };
    stLabel.alignment = leftAl;

    // Opening Qty sum (col E)
    const dL = colLetter(COL_OPENQTY);
    ws.getCell(stRow, COL_OPENQTY).value = {
      formula: `SUM(${dL}${gb.firstRow}:${dL}${gb.lastRow})`,
      result: Math.round(gb.items.reduce((s, i) => s + i.openQty, 0)),
    } as ExcelJS.CellValue;
    ws.getCell(stRow, COL_OPENQTY).numFmt = QTY_FMT;
    ws.getCell(stRow, COL_OPENQTY).alignment = right;

    // Per-day group totals:
    //   Qty   = SUM formula (live)
    //   Sales = SUMPRODUCT(qty, salePrice) — no IF(ISNUMBER); blank qty cells treated as 0 by Excel
    //   Profit = SUMPRODUCT(qty, profitBag) — profitBag col returns 0 (not "") for no-sale days
    for (let d = 0; d < dayCount; d++) {
      const b = dayBase + d * COLS_PER_DAY;
      const qL = colLetter(b),
        pL = colLetter(b + 1),
        prL = colLetter(b + 2);
      const qtyTot = Math.round(gb.items.reduce((s, i) => s + (i.salesByDate.get(dates[d])?.qty ?? 0), 0));
      const salTot = r2(
        gb.items.reduce((s, i) => {
          const ds = i.salesByDate.get(dates[d]);
          return s + (ds?.totalSales ?? 0) - (ds?.totalDeduction ?? 0);
        }, 0)
      );
      const cstTot = r2(gb.items.reduce((s, i) => s + (i.salesByDate.get(dates[d])?.totalCost ?? 0), 0));
      const profTot = r2(salTot - cstTot);

      // Qty — SUM formula (whole units)
      ws.getCell(stRow, b).value = {
        formula: `SUM(${qL}${gb.firstRow}:${qL}${gb.lastRow})`,
        result: qtyTot,
      } as ExcelJS.CellValue;
      ws.getCell(stRow, b).numFmt = QTY_FMT;
      ws.getCell(stRow, b).alignment = right;

      // Total Sales — SUMPRODUCT(qtyRange, salePriceRange); blank cells = 0 in Excel
      ws.getCell(stRow, b + 1).value = {
        formula: `SUMPRODUCT(${qL}${gb.firstRow}:${qL}${gb.lastRow},${pL}${gb.firstRow}:${pL}${gb.lastRow})`,
        result: salTot || 0,
      } as ExcelJS.CellValue;
      ws.getCell(stRow, b + 1).numFmt = MONEY_FMT;
      ws.getCell(stRow, b + 1).alignment = right;

      // Total Profit — SUMPRODUCT(qtyRange, profitBagRange); profitBag returns 0 for no-sale days
      ws.getCell(stRow, b + 2).value = {
        formula: `SUMPRODUCT(${qL}${gb.firstRow}:${qL}${gb.lastRow},${prL}${gb.firstRow}:${prL}${gb.lastRow})`,
        result: profTot || 0,
      } as ExcelJS.CellValue;
      ws.getCell(stRow, b + 2).numFmt = MONEY_FMT;
      ws.getCell(stRow, b + 2).alignment = right;
    }

    // Closing Qty/Value sums (close qty can be negative — no clamping)
    const cqL = colLetter(closeQtyCol),
      cvL = colLetter(closeQtyCol + 1);
    ws.getCell(stRow, closeQtyCol).value = {
      formula: `SUM(${cqL}${gb.firstRow}:${cqL}${gb.lastRow})`,
      result: Math.round(gb.items.reduce((s, i) => s + i.closeQty, 0)),
    } as ExcelJS.CellValue;
    ws.getCell(stRow, closeQtyCol).numFmt = QTY_FMT;
    ws.getCell(stRow, closeQtyCol).alignment = right;

    ws.getCell(stRow, closeQtyCol + 1).value = {
      formula: `SUM(${cvL}${gb.firstRow}:${cvL}${gb.lastRow})`,
      result: r2(gb.items.reduce((s, i) => s + i.closeValue, 0)),
    } as ExcelJS.CellValue;
    ws.getCell(stRow, closeQtyCol + 1).numFmt = MONEY_FMT;
    ws.getCell(stRow, closeQtyCol + 1).alignment = right;
  }
  return {
    cashHdrRow,
    cashSubHdrRow,
    closeQtyCol,
    dayBase,
    depositRow,
    openCashRow,
    paymentsHdrRow,
    receiptRow,
    subtotalRowNums,
    totalCols,
    totalRowNum,
    ws,
  };
}
