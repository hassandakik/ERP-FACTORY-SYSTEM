import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { stockLedgerText } from "@/i18n/catalog/stock-ledger";

type Balance = { quantity: number; rate: number; value: number };
type ClosingRow = { name: string; code?: string; closing: Balance };
type OpeningClosingRow = ClosingRow & { opening: Balance };

const num = (value: number | null | undefined) => (Number.isFinite(Number(value)) ? String(Number(value ?? 0)) : null);
const text = (value: string | null | undefined) => (value && value.trim() ? value : null);

/*
 * ERP opening/closing stock summaries and their stock-group item details
 * (/opening-stock, /opening-stock/:groupId, /closing-stock-summary,
 * /closing-stock/:groupId). Every endpoint scopes rows to the active company
 * and returns all stock groups or all items of the group, with no limit. The
 * routes are ERP-only (`stock_items` page permission) and the same rows already
 * render quantity, rate and value, so those values may be filtered. Grand
 * totals, per-group drill-down and the original exports keep the full list.
 */
export const openingClosingColumns = defineLoadedTableColumns(
  ["name", "openingQty", "openingRate", "openingValue", "closingQty", "closingRate", "closingValue"] as const,
  {
    get name() {
      return stockLedgerText("stock-ledger.particulars");
    },
    get openingQty() {
      return stockLedgerText("stock-ledger.openingQty");
    },
    get openingRate() {
      return stockLedgerText("stock-ledger.openingRate");
    },
    get openingValue() {
      return stockLedgerText("stock-ledger.openingValue");
    },
    get closingQty() {
      return stockLedgerText("stock-ledger.closingQty");
    },
    get closingRate() {
      return stockLedgerText("stock-ledger.closingRate");
    },
    get closingValue() {
      return stockLedgerText("stock-ledger.closingValue");
    },
  },
  {
    name: "text",
    openingQty: "number",
    openingRate: "number",
    openingValue: "number",
    closingQty: "number",
    closingRate: "number",
    closingValue: "number",
  },
  {
    name: (row: OpeningClosingRow) => text(row.name),
    openingQty: (row: OpeningClosingRow) => num(row.opening.quantity),
    openingRate: (row: OpeningClosingRow) => num(row.opening.rate),
    openingValue: (row: OpeningClosingRow) => num(row.opening.value),
    closingQty: (row: OpeningClosingRow) => num(row.closing.quantity),
    closingRate: (row: OpeningClosingRow) => num(row.closing.rate),
    closingValue: (row: OpeningClosingRow) => num(row.closing.value),
  }
);

export const closingColumns = defineLoadedTableColumns(
  ["name", "code", "closingQty", "closingRate", "closingValue"] as const,
  {
    get name() {
      return stockLedgerText("stock-ledger.particulars");
    },
    get code() {
      return stockLedgerText("stock-ledger.code");
    },
    get closingQty() {
      return stockLedgerText("stock-ledger.quantity");
    },
    get closingRate() {
      return stockLedgerText("stock-ledger.rate");
    },
    get closingValue() {
      return stockLedgerText("stock-ledger.value");
    },
  },
  { name: "text", code: "text", closingQty: "number", closingRate: "number", closingValue: "number" },
  {
    name: (row: ClosingRow) => text(row.name),
    code: (row: ClosingRow) => text(row.code),
    closingQty: (row: ClosingRow) => num(row.closing.quantity),
    closingRate: (row: ClosingRow) => num(row.closing.rate),
    closingValue: (row: ClosingRow) => num(row.closing.value),
  }
);

/** Group summaries have no item code. */
export const closingGroupColumns = defineLoadedTableColumns(
  ["name", "closingQty", "closingRate", "closingValue"] as const,
  closingColumns.labels,
  closingColumns.kinds,
  closingColumns.values
);
