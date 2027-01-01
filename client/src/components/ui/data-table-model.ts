import type * as React from "react";
import { isValidElement } from "react";
import { ColumnFilterMenu } from "./column-filter-menu";

/** Logical alignment: `start`/`end` follow the reading direction, so RTL pages mirror correctly. */
export type DataTableAlign = "start" | "center" | "end";

/**
 * How a column appears in the phone card layout.
 *  - `title`: the card heading (defaults to the first visible column);
 *  - `subtitle`: a muted line under the heading;
 *  - `field`: a label/value pair (default);
 *  - `wide`: a label/value pair that spans the card;
 *  - `actions`: rendered in the card footer (buttons, menus);
 *  - `hidden`: not shown on phones (ordinals, decoration).
 */
export type DataTablePhoneRole = "title" | "subtitle" | "field" | "wide" | "actions" | "hidden";

export type DataTableSortDirection = "asc" | "desc";
export interface DataTableSort {
  columnId: string;
  direction: DataTableSortDirection;
}

type DataAttributes = { [key: `data-${string}`]: string | number | boolean | undefined };
export type DataTableCellProps = React.TdHTMLAttributes<HTMLTableCellElement> & DataAttributes;
export type DataTableRowProps = React.HTMLAttributes<HTMLTableRowElement> & DataAttributes;

export interface DataTableColumn<Row> {
  /** Stable id (used for sorting and React keys). */
  id: string;
  header: React.ReactNode;
  /** Optional interactive desktop heading; header remains the plain phone label. */
  headerMenu?: React.ReactNode;
  /** Plain-text label for phone fields when `header` is not plain text. */
  label?: string;
  /** Raw value of the cell. Feeds `format`, the default cell and sorting. */
  value?: (row: Row) => unknown;
  /** Formatting hook for the raw value (money, quantity, dates). */
  format?: (value: unknown, row: Row) => React.ReactNode;
  /** Full cell renderer. Wins over `value`/`format`. */
  cell?: (row: Row, index: number) => React.ReactNode;
  /** Numeric column: end-aligned, tabular digits, never wrapped. */
  numeric?: boolean;
  align?: DataTableAlign;
  /** CSS width of the column (for example "8rem" or "120px"). */
  width?: string;
  className?: string | ((row: Row, index: number) => string | undefined);
  headerClassName?: string;
  /** Extra attributes for a body cell (data-testid, colSpan, title...). `"data-mobile-cell": "hidden"` leaves the field off that row's phone card. */
  cellProps?: (row: Row, index: number) => DataTableCellProps;
  headerProps?: React.ThHTMLAttributes<HTMLTableCellElement> & DataAttributes;
  /** Makes the header a sort button. Sorts by `sortValue`, else `value`. */
  sortable?: boolean;
  sortValue?: (row: Row) => string | number | Date | null | undefined;
  /** Footer cell (totals). */
  footer?: React.ReactNode;
  /**
   * Puts the column in the total bar: works the total out from the listed rows, so it follows the
   * filters. Pair with `sumRows`. A list split into pages also passes `totalRows` to the table.
   */
  total?: (rows: readonly Row[]) => React.ReactNode;
  footerClassName?: string;
  phone?: DataTablePhoneRole;
  /**
   * Desktop row span: a value above 1 spans that many rows, 0 omits the cell (a row covered by an
   * earlier span). Phone cards always show the value.
   */
  rowSpan?: (row: Row, index: number) => number;
  /**
   * Merged cells, such as a group's heading row: above 1 spans that many columns, 0 leaves out a
   * cell covered by the one before it. A left-out cell is left off the phone card too.
   */
  colSpan?: (row: Row, index: number) => number;
  /** Renders the body cell as `<th scope="row">` (the row's name in a matrix). */
  rowHeader?: boolean;
}

/** Columns may be written inline with conditions: `mode === "low" && { ... }`. */
export type DataTableColumnInput<Row> = DataTableColumn<Row> | false | null | undefined;

export function visibleColumns<Row>(columns: ReadonlyArray<DataTableColumnInput<Row>>): DataTableColumn<Row>[] {
  return columns.filter((column): column is DataTableColumn<Row> => Boolean(column));
}

export function columnAlign<Row>(column: DataTableColumn<Row>): DataTableAlign {
  return column.align ?? (column.numeric ? "end" : "start");
}

/** Whether any column asks the table to work out its total. */
export function hasComputedTotals<Row>(columns: readonly DataTableColumn<Row>[]): boolean {
  return columns.some((column) => column.total);
}

/** Turns each column's `total` into its footer, and names the bar in the first free column before the totals. */
export function withComputedTotals<Row>(
  columns: DataTableColumn<Row>[],
  rows: readonly Row[],
  label: React.ReactNode
): DataTableColumn<Row>[] {
  const firstTotal = columns.findIndex((column) => column.total || column.footer != null);
  const labelIndex = columns.findIndex(
    (column, index) =>
      index < firstTotal && column.header !== "" && column.phone !== "hidden" && column.phone !== "actions"
  );
  return columns.map((column, index) => {
    if (column.total) return { ...column, footer: column.total(rows) };
    return label != null && index === labelIndex ? { ...column, footer: label } : column;
  });
}

export const ALIGN_CLASS: Record<DataTableAlign, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
};

export function renderCellContent<Row>(column: DataTableColumn<Row>, row: Row, index: number): React.ReactNode {
  if (column.cell) return column.cell(row, index);
  const value = column.value ? column.value(row) : undefined;
  if (column.format) return column.format(value, row);
  if (value === null || value === undefined || value === "") return "—";
  return value as React.ReactNode;
}

export function cellClassName<Row>(column: DataTableColumn<Row>, row: Row, index: number): string | undefined {
  return typeof column.className === "function" ? column.className(row, index) : column.className;
}

function comparable(value: unknown): string | number | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    // Decimal strings from the API sort as numbers.
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return trimmed;
  }
  return String(value);
}

/** Stable sort; empty values always sink to the bottom whatever the direction. */
export function sortRows<Row>(
  rows: readonly Row[],
  columns: DataTableColumn<Row>[],
  sort: DataTableSort | null | undefined
): readonly Row[] {
  if (!sort) return rows;
  const column = columns.find((candidate) => candidate.id === sort.columnId);
  const read = column?.sortValue ?? column?.value;
  if (!column || !read) return rows;
  const factor = sort.direction === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, key: comparable(read(row)) }))
    .sort((left, right) => {
      if (left.key === null && right.key === null) return left.index - right.index;
      if (left.key === null) return 1;
      if (right.key === null) return -1;
      let result: number;
      if (typeof left.key === "number" && typeof right.key === "number") result = left.key - right.key;
      else
        result = String(left.key).localeCompare(String(right.key), undefined, { numeric: true, sensitivity: "base" });
      return result === 0 ? left.index - right.index : result * factor;
    })
    .map((entry) => entry.row);
}

export function nextSort(current: DataTableSort | null | undefined, columnId: string): DataTableSort {
  if (current?.columnId === columnId) {
    return { columnId, direction: current.direction === "asc" ? "desc" : "asc" };
  }
  return { columnId, direction: "asc" };
}

/** Text used for a column's phone label. */
export function columnLabel<Row>(column: DataTableColumn<Row>): React.ReactNode {
  if (column.label != null) return column.label;
  const header = column.header;
  // Older table columns may put their menu directly in header. Never mount
  // that interactive control in every card field or totals label.
  if (isValidElement<{ label: string }>(header) && header.type === ColumnFilterMenu) return header.props.label;
  return header;
}

/** Whether a merged cell of this row covers the column. */
export function isCovered<Row>(column: DataTableColumn<Row>, row: Row, index: number): boolean {
  return column.colSpan?.(row, index) === 0;
}

/** Splits columns into the phone card's slots. */
export function phoneSlots<Row>(columns: DataTableColumn<Row>[]) {
  const explicitTitle = columns.find((column) => column.phone === "title");
  const title =
    explicitTitle ?? columns.find((column) => !column.phone || column.phone === "field" || column.phone === "wide");
  return {
    title,
    subtitles: columns.filter((column) => column.phone === "subtitle"),
    fields: columns.filter(
      (column) => column !== title && (!column.phone || column.phone === "field" || column.phone === "wide")
    ),
    actions: columns.filter((column) => column.phone === "actions"),
  };
}
