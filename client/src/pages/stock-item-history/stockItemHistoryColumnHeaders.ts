import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { StockItemSummary } from "./StockItemHistoryTypes";
import type { Transaction } from "@/pages/stock-item-vouchers/StockItemVouchersTypes";
import { stockItemsText } from "@/i18n/catalog/stock-items";

type MonthRow = StockItemSummary["monthlyData"][number];

const num = (value: number | null | undefined) => (Number.isFinite(Number(value)) ? String(Number(value ?? 0)) : null);
const text = (value: string | null | undefined) => (value && value.trim() ? value : null);

/*
 * /stock-items/:id/history and /stock-items/:id/history/:year/:month.
 *
 * Both endpoints check the active company, have no row limit and return the
 * whole year (twelve month buckets) or the whole month. Closing balances are
 * computed on the server over the original chronological rows, so header rules
 * only hide rows: they never recompute a balance, the Grand Total/Totals row or
 * the export. Every filterable value is one the same table already renders on
 * this ERP-only page (the `stock_items` page permission; POS has no route here).
 */
export const stockItemMonthColumns = defineLoadedTableColumns(
  ["month", "inwardQty", "inwardValue", "outwardQty", "outwardValue", "closingQty", "closingValue"] as const,
  {
    get month() {
      return stockItemsText("stock-items.month");
    },
    get inwardQty() {
      return stockItemsText("stock-items.inwardsQty");
    },
    get inwardValue() {
      return stockItemsText("stock-items.inwardsValue");
    },
    get outwardQty() {
      return stockItemsText("stock-items.outwardsQty");
    },
    get outwardValue() {
      return stockItemsText("stock-items.outwardsValue");
    },
    get closingQty() {
      return stockItemsText("stock-items.closingQty");
    },
    get closingValue() {
      return stockItemsText("stock-items.closingValue");
    },
  },
  {
    month: "text",
    inwardQty: "number",
    inwardValue: "number",
    outwardQty: "number",
    outwardValue: "number",
    closingQty: "number",
    closingValue: "number",
  },
  {
    month: (row: MonthRow) => text(row.monthName),
    inwardQty: (row: MonthRow) => num(row.inwardQty),
    inwardValue: (row: MonthRow) => num(row.inwardValue),
    outwardQty: (row: MonthRow) => num(row.outwardQty),
    outwardValue: (row: MonthRow) => num(row.outwardValue),
    closingQty: (row: MonthRow) => num(row.closingQty),
    closingValue: (row: MonthRow) => num(row.closingValue),
  }
);

/** The outward rate/value exactly as the cell shows it (POS rows show the selling price). */
export const displayedOutwardRate = (txn: Transaction) =>
  txn.isPOS && txn.posSellingRate ? txn.posSellingRate : txn.outwardRate;
export const displayedOutwardValue = (txn: Transaction) =>
  txn.isPOS && txn.posSellingValue ? txn.posSellingValue : txn.outwardValue;

/** Voucher dates are calendar days; keep the literal day rather than a time-zone shifted one. */
const calendarDay = (value: string | null | undefined) => {
  const day = value?.slice(0, 10) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
};

export const stockItemVoucherColumns = defineLoadedTableColumns(
  [
    "date",
    "particulars",
    "vchType",
    "inwardQty",
    "inwardRate",
    "inwardValue",
    "outwardQty",
    "outwardRate",
    "outwardValue",
    "closingQty",
    "closingRate",
    "closingValue",
  ] as const,
  {
    get date() {
      return stockItemsText("stock-items.date");
    },
    get particulars() {
      return stockItemsText("stock-items.particulars");
    },
    get vchType() {
      return stockItemsText("stock-items.vchType");
    },
    get inwardQty() {
      return stockItemsText("stock-items.inwardsQty");
    },
    get inwardRate() {
      return stockItemsText("stock-items.inwardsRate");
    },
    get inwardValue() {
      return stockItemsText("stock-items.inwardsValue");
    },
    get outwardQty() {
      return stockItemsText("stock-items.outwardsQty");
    },
    get outwardRate() {
      return stockItemsText("stock-items.outwardsRate");
    },
    get outwardValue() {
      return stockItemsText("stock-items.outwardsValue");
    },
    get closingQty() {
      return stockItemsText("stock-items.closingQty");
    },
    get closingRate() {
      return stockItemsText("stock-items.closingRate");
    },
    get closingValue() {
      return stockItemsText("stock-items.closingValue");
    },
  },
  {
    date: "date",
    particulars: "text",
    vchType: "text",
    inwardQty: "number",
    inwardRate: "number",
    inwardValue: "number",
    outwardQty: "number",
    outwardRate: "number",
    outwardValue: "number",
    closingQty: "number",
    closingRate: "number",
    closingValue: "number",
  },
  {
    date: (txn: Transaction) => calendarDay(txn.date),
    particulars: (txn: Transaction) => text(txn.particulars),
    vchType: (txn: Transaction) => text(txn.vchType),
    inwardQty: (txn: Transaction) => num(txn.inwardQty),
    inwardRate: (txn: Transaction) => num(txn.inwardRate),
    inwardValue: (txn: Transaction) => num(txn.inwardValue),
    outwardQty: (txn: Transaction) => num(txn.outwardQty),
    outwardRate: (txn: Transaction) => num(displayedOutwardRate(txn)),
    outwardValue: (txn: Transaction) => num(displayedOutwardValue(txn)),
    closingQty: (txn: Transaction) => num(txn.closingQty),
    closingRate: (txn: Transaction) => num(txn.closingRate),
    closingValue: (txn: Transaction) => num(txn.closingValue),
  }
);
