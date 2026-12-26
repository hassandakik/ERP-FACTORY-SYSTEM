// Extracted from ./daybookDesktopRows.tsx
import { parseISO } from "date-fns";
import { TableCell, TableRow } from "@/components/ui/table";
import type { DaybookTableProps } from "./daybookTableProps";
import type { DaybookRow } from "@/pages/daybook/types";
import { DaybookMessage } from "@/i18n/catalog/daybook";

export function appendDaybookDateSeparator(
  row: DaybookRow,
  offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>,
  lastDate: string,
  visibleRows: DaybookTableProps["visibleRows"],
  tableRows: React.JSX.Element[],
  hideAmounts: DaybookTableProps["hideAmounts"],
  formatDisplayDate: DaybookTableProps["formatDisplayDate"],
  formatAmount: DaybookTableProps["formatAmount"]
) {
  const rowDate = row._type === "voucher" ? row.data.voucherDate : row.data.offloadedAt.slice(0, 10);
  if (!offloadAlphabetical && rowDate !== lastDate) {
    const dayRows = visibleRows.filter((r) => {
      const d = r._type === "voucher" ? r.data.voucherDate : r.data.offloadedAt.slice(0, 10);
      return d === rowDate;
    });
    const dayTotal = dayRows.reduce((sum, r) => addRowAmount(r, sum), 0);
    tableRows.push(
      <DateSeparatorRow
        key={`date-sep-${rowDate}`}
        dayRows={dayRows}
        dayTotal={dayTotal}
        formatAmount={formatAmount}
        formatDisplayDate={formatDisplayDate}
        hideAmounts={hideAmounts}
        rowDate={rowDate}
      />
    );
    lastDate = rowDate;
  }
  return { lastDate };
}

function addRowAmount(r: DaybookRow, sum: number) {
  const amt =
    r._type === "voucher"
      ? parseFloat(String(r.data.totalAmount || "0"))
      : parseFloat(String(r.data.itemsTotal || "0"));
  return sum + amt;
}

function DateSeparatorRow({
  dayRows,
  dayTotal,
  formatAmount,
  formatDisplayDate,
  hideAmounts,
  rowDate,
}: {
  dayRows: DaybookRow[];
  dayTotal: number;
  formatAmount: DaybookTableProps["formatAmount"];
  formatDisplayDate: DaybookTableProps["formatDisplayDate"];
  hideAmounts: DaybookTableProps["hideAmounts"];
  rowDate: string;
}) {
  return (
    <TableRow className="bg-muted/40 pointer-events-none select-none">
      <TableCell colSpan={hideAmounts ? 4 : 5} className="sticky start-0 bg-inherit z-10 py-1.5">
        <div className="flex items-center justify-between">
          <DayHeading formatDisplayDate={formatDisplayDate} rowDate={rowDate} dayRows={dayRows} />
          {!hideAmounts && (
            <span className="text-xs font-mono font-medium text-muted-foreground">{formatAmount(dayTotal)}</span>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function DayHeading({
  formatDisplayDate,
  rowDate,
  dayRows,
}: {
  formatDisplayDate: (date: Date | string) => string;
  rowDate: string;
  dayRows: DaybookRow[];
}) {
  return (
    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
      {formatDisplayDate(parseISO(rowDate))}
      <span className="ms-2 font-normal normal-case text-muted-foreground/70">
        ({dayRows.length}{" "}
        {dayRows.length === 1 ? <DaybookMessage k="daybook.entry" /> : <DaybookMessage k="daybook.entries" />})
      </span>
    </span>
  );
}
