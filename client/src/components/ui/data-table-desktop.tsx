import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { cn } from "@/lib/utils";

import {
  ALIGN_CLASS,
  cellClassName,
  columnAlign,
  isCovered,
  renderCellContent,
  type DataTableColumn,
  type DataTableRowProps,
  type DataTableSort,
} from "./data-table-model";
import type { DataTableRowHandlers } from "./data-table-rows";
import { TableBody, TableCell, TableFooter, TableHead, TableRow, TableRowHeader } from "./table";

function SortIcon({ direction }: { direction?: "asc" | "desc" }) {
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;
  return <Icon aria-hidden="true" className={cn("h-3 w-3 shrink-0", !direction && "opacity-40")} />;
}

export function HeaderCell<Row>({
  column,
  sort,
  onSort,
}: {
  column: DataTableColumn<Row>;
  sort: DataTableSort | null | undefined;
  onSort: (columnId: string) => void;
}) {
  const align = columnAlign(column);
  const direction = sort?.columnId === column.id ? sort.direction : undefined;
  return (
    <TableHead
      {...column.headerProps}
      aria-sort={
        column.sortable
          ? direction === "asc"
            ? "ascending"
            : direction === "desc"
              ? "descending"
              : "none"
          : column.headerProps?.["aria-sort"]
      }
      className={cn(ALIGN_CLASS[align], column.headerClassName, column.headerProps?.className)}
      style={{ width: column.width, ...column.headerProps?.style }}
    >
      {column.headerMenu ??
        (column.sortable ? (
          <button
            type="button"
            onClick={() => onSort(column.id)}
            className={cn(
              "inline-flex min-h-6 items-center gap-1 uppercase hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              align === "end" && "flex-row-reverse"
            )}
          >
            <span>{column.header}</span>
            <SortIcon direction={direction} />
          </button>
        ) : column.header === "" && column.label ? (
          <span className="sr-only">{column.label}</span>
        ) : (
          column.header
        ))}
    </TableHead>
  );
}

function DataTableBodyCell<Row>({ column, row, index }: { column: DataTableColumn<Row>; row: Row; index: number }) {
  const span = column.rowSpan?.(row, index);
  if (span === 0 || isCovered(column, row, index)) return null;
  const columnsWide = column.colSpan?.(row, index);
  const extra = column.cellProps?.(row, index);
  const Cell = column.rowHeader ? TableRowHeader : TableCell;
  return (
    <Cell
      rowSpan={span && span > 1 ? span : undefined}
      colSpan={columnsWide && columnsWide > 1 ? columnsWide : undefined}
      {...extra}
      className={cn(
        ALIGN_CLASS[columnAlign(column)],
        column.numeric && "whitespace-nowrap tabular-nums",
        cellClassName(column, row, index),
        extra?.className
      )}
    >
      {renderCellContent(column, row, index)}
    </Cell>
  );
}

/** One desktop row plus its optional detail row. */
export function DataTableDesktopRow<Row>({
  columns,
  row,
  index,
  handlers,
  detail,
}: {
  columns: readonly DataTableColumn<Row>[];
  row: Row;
  index: number;
  handlers: DataTableRowHandlers<Row>;
  detail: React.ReactNode;
}) {
  const { className: rowClass, ...rowAttributes } = handlers.rowAttributes(row, index);
  return (
    <>
      <TableRow
        {...rowAttributes}
        className={cn(
          handlers.clickable &&
            "cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          rowClass
        )}
      >
        {columns.map((column) => (
          <DataTableBodyCell key={column.id} column={column} row={row} index={index} />
        ))}
      </TableRow>
      {detail ? (
        <TableRow data-data-table-detail="">
          <TableCell colSpan={columns.length}>{detail}</TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

/** The loading / error / empty message in place of the rows. */
export function DataTableStateBody({ colSpan, state }: { colSpan: number; state: React.ReactNode }) {
  return (
    <TableBody>
      <TableRow>
        <TableCell colSpan={colSpan} className="py-8 text-center text-sm text-muted-foreground">
          {state}
        </TableCell>
      </TableRow>
    </TableBody>
  );
}

/** Column footers (totals) and any custom footer rows. */
export function DataTableFooter<Row>({
  columns,
  showColumnFooter,
  footerRows,
  rowProps,
  sticky,
}: {
  columns: readonly DataTableColumn<Row>[];
  showColumnFooter: boolean;
  footerRows?: React.ReactNode;
  rowProps?: DataTableRowProps;
  sticky?: boolean;
}) {
  return (
    <TableFooter className={cn(sticky && "sticky bottom-0 z-20 bg-muted")}>
      {showColumnFooter ? (
        <TableRow
          {...rowProps}
          className={cn("border-t-2 bg-muted font-semibold odd:bg-muted even:bg-muted", rowProps?.className)}
        >
          {columns.map((column) => (
            <TableCell
              key={column.id}
              className={cn(
                ALIGN_CLASS[columnAlign(column)],
                column.numeric && "whitespace-nowrap tabular-nums",
                column.footerClassName
              )}
            >
              {column.footer}
            </TableCell>
          ))}
        </TableRow>
      ) : null}
      {footerRows}
    </TableFooter>
  );
}
