import * as React from "react";

import { cn } from "@/lib/utils";

import {
  cellClassName,
  columnLabel,
  phoneSlots,
  renderCellContent,
  type DataTableCellProps,
  type DataTableColumn,
} from "./data-table-model";
import type { DataTableRowHandlers } from "./data-table-rows";

interface DataTableCardsProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row, index: number) => React.Key;
  handlers: DataTableRowHandlers<Row>;
  state: React.ReactNode;
  /** Totals show with the rows, and beside an empty list when the table asks for it. */
  showTotals: boolean;
  /** Names the totals card when the table worked the totals out itself. */
  totalsHeading?: React.ReactNode;
  testId?: string;
  ariaLabel?: string;
  className?: string;
  renderRowDetail?: (row: Row, index: number) => React.ReactNode;
}

/** Strips table-only attributes (colSpan, rowSpan, scope) from a cell's props so they fit a `dd`. */
function valueProps(props: DataTableCellProps | undefined): {
  rest: React.HTMLAttributes<HTMLSpanElement>;
  className?: string;
} {
  if (!props) return { rest: {} };
  const { colSpan: _colSpan, rowSpan: _rowSpan, scope: _scope, headers: _headers, className, ...rest } = props;
  return { rest: rest as React.HTMLAttributes<HTMLSpanElement>, className };
}

function CardValue<Row>({ column, row, index }: { column: DataTableColumn<Row>; row: Row; index: number }) {
  const { rest, className } = valueProps(column.cellProps?.(row, index));
  return (
    <span
      {...rest}
      className={cn(
        "min-w-0 wrap-break-word",
        cellClassName(column, row, index),
        className,
        // Desktop column caps (`truncate`, `whitespace-nowrap`) would push a long value out of the card.
        "whitespace-normal! overflow-visible!"
      )}
    >
      {renderCellContent(column, row, index)}
    </span>
  );
}

/** The column footers as one labelled totals card. */
function CardTotals<Row>({ totals, heading }: { totals: DataTableColumn<Row>[]; heading?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-muted/40 p-3" data-data-table-totals="">
      {heading ? <p className="mb-2 text-sm font-semibold">{heading}</p> : null}
      <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2">
        {totals.map((column) => (
          <div key={column.id} className="min-w-0">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {columnLabel(column)}
            </dt>
            <dd className={cn("mt-0.5 text-sm font-semibold", column.numeric && "tabular-nums")}>{column.footer}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CardActions<Row>({ actions, row, index }: { actions: DataTableColumn<Row>[]; row: Row; index: number }) {
  if (actions.length === 0) return null;
  return (
    <div
      className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t pt-2"
      data-card-actions=""
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {actions.map((column) => (
        <CardValue key={column.id} column={column} row={row} index={index} />
      ))}
    </div>
  );
}

/**
 * Phone presentation of DataTable: every row is a card with the title column as its heading,
 * the remaining columns as label/value pairs and action columns in a footer.
 */
export function DataTableCards<Row>({
  columns,
  rows,
  rowKey,
  handlers,
  state,
  showTotals,
  totalsHeading,
  testId,
  ariaLabel,
  className,
  renderRowDetail,
}: DataTableCardsProps<Row>) {
  const { title, subtitles, fields, actions } = phoneSlots(columns);
  const totals = columns.filter((column) => column.footer != null && column.phone !== "hidden");

  return (
    <div data-data-table="cards" className={cn("min-w-0", className)}>
      {state ? (
        <div className="grid min-w-0 gap-3">
          <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {state}
          </div>
          {showTotals && totals.length > 0 ? <CardTotals totals={totals} heading={totalsHeading} /> : null}
        </div>
      ) : (
        <ul role="list" aria-label={ariaLabel} data-testid={testId} className="grid min-w-0 gap-3">
          {rows.map((row, index) => {
            const {
              className: rowClass,
              "aria-selected": rowSelected,
              ...rowAttributes
            } = handlers.rowAttributes(row, index);
            return (
              <li
                key={rowKey(row, index)}
                {...(rowAttributes as React.HTMLAttributes<HTMLLIElement>)}
                aria-current={rowSelected === true ? true : undefined}
                data-data-table-card=""
                className={cn(
                  "min-w-0 rounded-lg border bg-card p-3 text-card-foreground shadow-xs",
                  handlers.clickable &&
                    "cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  handlers.isSelected(row) && "border-primary bg-primary/5",
                  rowClass
                )}
              >
                {title ? (
                  <div className="min-w-0 text-sm font-semibold leading-snug" data-card-title="">
                    <CardValue column={title} row={row} index={index} />
                  </div>
                ) : null}
                {subtitles.map((column) => (
                  <div key={column.id} className="mt-0.5 min-w-0 text-xs text-muted-foreground">
                    <CardValue column={column} row={row} index={index} />
                  </div>
                ))}
                {fields.length > 0 ? (
                  <dl className="mt-2 grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 border-t pt-2">
                    {fields.map((column) => (
                      <div key={column.id} className={cn("min-w-0", column.phone === "wide" && "col-span-2")}>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          {columnLabel(column)}
                        </dt>
                        <dd
                          className={cn(
                            "mt-0.5 min-w-0 text-sm",
                            // Values sit under their label, so they always start-align on a card.
                            column.numeric && "tabular-nums",
                            "text-start"
                          )}
                        >
                          <CardValue column={column} row={row} index={index} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {renderRowDetail ? renderRowDetail(row, index) : null}
                <CardActions actions={actions} row={row} index={index} />
              </li>
            );
          })}
          {totals.length > 0 ? (
            <li className="min-w-0">
              <CardTotals totals={totals} heading={totalsHeading} />
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
