import { CLR_ROW_ALT, CLR_WHITE, type InvoiceData } from "./generateInvoicePdfWrapText";
import Decimal from "decimal.js";

function ledgerTotalUSD(d: InvoiceData, isZmwInvoice: boolean, totalAmt: number) {
  return isZmwInvoice && d.nativeZmwTotal != null && d.exchangeRate != null
    ? new Decimal(d.nativeZmwTotal).div(d.exchangeRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
    : totalAmt;
}

export function summaryDimensions(d: InvoiceData, isZmwInvoice: boolean, totalAmt: number) {
  const totalUSD = ledgerTotalUSD(d, isZmwInvoice, totalAmt);

  // ── TOTAL + TOTAL PAID + footer — keep together on the same page ─────────────
  const totH = d.compactMode ? 14 : 18;
  const paidH = d.compactMode ? 24 : 32;
  return { totH, paidH, totalUSD };
}

export function lineSign(totalPL: number) {
  return totalPL > 0 ? "+" : totalPL < 0 ? "-" : "";
}

export function rowBackground(rowIndex: number) {
  return rowIndex % 2 === 1 ? CLR_ROW_ALT : CLR_WHITE;
}

export function rowHeight(ROW_H: number, descLines: string[], LINE_H_PT: number, d: InvoiceData) {
  return Math.max(ROW_H, descLines.length * LINE_H_PT + (d.compactMode ? 4 : 6));
}

export type InvoiceRowLayout = {
  drawTableHeader: (atY: number) => number;
  d: InvoiceData;
  COL_DESC_W: number;
  pageCount: number;
  innerDividers: number[];
  X_DESC: number;
  X_QTY: number;
  COL_QTY_W: number;
  X_RATE: number;
  COL_RATE_W: number;
  X_AMT: number;
  COL_AMT_W: number;
  hideProfitCols: boolean;
  X_CFG: number;
  COL_CFG_W: number;
  X_PLB: number;
  COL_PLB_W: number;
  X_TPL: number;
  COL_TPL_W: number;
  isZmwInvoice: boolean;
};
