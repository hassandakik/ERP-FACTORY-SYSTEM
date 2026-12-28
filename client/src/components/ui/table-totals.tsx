import type { ReactNode } from "react";
import { shellText } from "@/i18n/catalog/shell";
import { cn } from "@/lib/utils";
import { TABLE_CELL_CLASS } from "./table-cell-class";

interface TableTotalRowProps {
  /** Columns before the first total; the word "Total" spans them. */
  labelSpan: number;
  /** One entry per column after the label. `null` leaves that column without a total. */
  totals: readonly ReactNode[];
  /** Columns after the last total (status, notes, actions). */
  trailing?: number;
  /** Padding and text size of a raw `<table>`. The shared `<Table>` needs none. */
  cellClassName?: string;
}

/** The total row of a hand-written table. A `DataTable` gives its columns a `total` instead. */
export function TableTotalRow({
  labelSpan,
  totals,
  trailing = 0,
  cellClassName = TABLE_CELL_CLASS,
}: TableTotalRowProps) {
  return (
    <tr className="border-t-2 bg-muted font-semibold" data-table-totals="">
      <td colSpan={labelSpan} data-mobile-cell="title" className={cn("text-start", cellClassName)}>
        {shellText("shell.total")}
      </td>
      {totals.map((total, index) => (
        <td
          key={index}
          data-mobile-cell={total == null ? "hidden" : "field"}
          className={cn("text-end tabular-nums whitespace-nowrap", cellClassName)}
        >
          {total}
        </td>
      ))}
      {trailing > 0 ? <td colSpan={trailing} data-mobile-cell="hidden" className={cellClassName} /> : null}
    </tr>
  );
}

/** `TableTotalRow` as the table's footer. Prints once, after the last row, not on every page. */
export function TableTotals({ className, ...row }: TableTotalRowProps & { className?: string }) {
  return (
    <tfoot className={cn("print:table-row-group", className)}>
      <TableTotalRow {...row} />
    </tfoot>
  );
}
