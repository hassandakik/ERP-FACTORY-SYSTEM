import type { ReactNode } from "react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { StockItemsMessage, stockItemsText } from "@/i18n/catalog/stock-items";
import { formatCount, formatDate } from "@/lib/format";
import {
  displayedOutwardRate,
  displayedOutwardValue,
  type stockItemVoucherColumns,
} from "@/pages/stock-item-history/stockItemHistoryColumnHeaders";
import type { Transaction } from "./StockItemVouchersTypes";
import type { useStockItemVouchersState } from "./useStockItemVouchersState";

type State = ReturnType<typeof useStockItemVouchersState>;
type IndexedTransaction = Transaction & { index: number };
type Column = DataTableColumn<IndexedTransaction>;
type Field = (typeof stockItemVoucherColumns.fields)[number];

/** The inwards, outwards and closing headings over their quantity, rate and value. */
export function MovementHeadings() {
  return (
    <TableRow>
      <TableCell colSpan={3} className="border-e" />
      <TableHead colSpan={3} className="text-center border-e">
        <StockItemsMessage k="stock-items.inwards" />
      </TableHead>
      <TableHead colSpan={3} className="text-center border-e">
        <StockItemsMessage k="stock-items.outwards" />
      </TableHead>
      <TableHead colSpan={3} className="text-center">
        <StockItemsMessage k="stock-items.closing" />
      </TableHead>
    </TableRow>
  );
}

interface ColumnOptions extends Pick<State, "formatAmount" | "getTransactionEditUrl" | "handleParticularsClick"> {
  renderMenu: (field: Field) => ReactNode;
  totals: NonNullable<State["data"]>["totals"] | undefined;
}

const text = stockItemsText;

const columnHeading = (label: string, field: Field, renderMenu: ColumnOptions["renderMenu"]) => ({
  id: field,
  header: label,
  headerMenu: (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {label}
      {renderMenu(field)}
    </span>
  ),
});

/** Date, particulars and voucher type. */
function descriptionColumns({
  getTransactionEditUrl,
  handleParticularsClick,
  renderMenu,
  totals,
}: Omit<ColumnOptions, "formatAmount">): Column[] {
  const heading = (label: string, field: Field) => columnHeading(label, field, renderMenu);
  return [
    {
      ...heading(text("stock-items.date"), "date"),
      width: "80px",
      headerClassName: "border-e",
      className: "border-e tabular-nums",
      cell: (txn) => (txn.isOpeningBalance ? "" : formatDate(txn.date)),
      footer: totals ? text("stock-items.totals") : undefined,
    },
    {
      ...heading(text("stock-items.particulars"), "particulars"),
      headerClassName: "border-e",
      className: (txn) => (txn.isOpeningBalance ? "border-e font-semibold" : "border-e"),
      cell: (txn) => {
        if (getTransactionEditUrl(txn))
          return (
            <button
              onClick={() => handleParticularsClick(txn)}
              className="text-start text-primary hover:underline cursor-pointer"
              data-testid={`link-particulars-${txn.index}`}
            >
              {txn.particulars}
            </button>
          );
        return txn.particulars;
      },
    },
    {
      ...heading(text("stock-items.vchType"), "vchType"),
      headerClassName: "border-e",
      className: "border-e text-xs",
      footerClassName: "border-e",
      cell: (txn) => txn.vchType,
    },
  ];
}

/** Quantity, rate and value of what came in, went out and is left. */
function movementColumns({
  formatAmount,
  renderMenu,
  totals,
}: Pick<ColumnOptions, "formatAmount" | "renderMenu" | "totals">): Column[] {
  const heading = (label: string, field: Field) => columnHeading(label, field, renderMenu);
  const quantity = (field: Field, read: (txn: Transaction) => number, total: number | undefined): Column => ({
    ...heading(text("stock-items.qty2"), field),
    numeric: true,
    width: "60px",
    cell: (txn) => formatCount(read(txn), { zero: "" }),
    footer: total === undefined ? undefined : formatCount(total, { zero: "" }),
  });
  type Money = Parameters<typeof formatAmount>[0];
  const amount = (
    field: Field,
    read: (txn: Transaction) => Money,
    total: Money,
    look: { header: string; width: string; className?: string }
  ): Column => ({
    ...heading(look.header, field),
    numeric: true,
    width: look.width,
    headerClassName: look.className,
    className: look.className,
    footerClassName: look.className,
    cell: (txn) => formatAmount(read(txn)),
    footer: totals ? formatAmount(total) : undefined,
  });
  const rate = { header: text("stock-items.rate"), width: "60px" };
  const value = { header: text("stock-items.value"), width: "80px" };
  return [
    quantity("inwardQty", (txn) => txn.inwardQty, totals?.inwardQty),
    amount("inwardRate", (txn) => txn.inwardRate, totals?.inwardRate, rate),
    amount("inwardValue", (txn) => txn.inwardValue, totals?.inwardValue, { ...value, className: "border-e" }),
    quantity("outwardQty", (txn) => txn.outwardQty, totals?.outwardQty),
    amount("outwardRate", displayedOutwardRate, totals?.outwardRate, rate),
    amount("outwardValue", displayedOutwardValue, totals?.outwardValue, { ...value, className: "border-e" }),
    { ...quantity("closingQty", (txn) => txn.closingQty, totals?.closingQty), className: "font-medium" },
    amount("closingRate", (txn) => txn.closingRate, totals?.closingRate, rate),
    { ...amount("closingValue", (txn) => txn.closingValue, totals?.closingValue, value), className: "font-medium" },
  ];
}

export const stockItemVoucherTableColumns = (options: ColumnOptions): Column[] => [
  ...descriptionColumns(options),
  ...movementColumns(options),
];
