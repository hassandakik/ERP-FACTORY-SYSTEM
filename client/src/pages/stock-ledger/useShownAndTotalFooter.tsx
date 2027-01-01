import type { ReactNode } from "react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";

/** One totalled column: over the rows left by the column filters, and over all rows. */
interface ShownAndTotal {
  shown: ReactNode;
  total: ReactNode;
}

/**
 * Totals of a list with column filters: a "Shown" line while a filter is on, above the total of
 * the whole list. The table gets two footer rows; phone cards get both amounts in the totals card.
 */
export function useShownAndTotalFooter<Row>({
  columns,
  amounts,
  filtered,
  shownLabel,
  totalLabel,
  shownTestId,
}: {
  columns: DataTableColumn<Row>[];
  amounts: Readonly<Record<string, ShownAndTotal>>;
  filtered: boolean;
  shownLabel: string;
  totalLabel: string;
  shownTestId: string;
}): { columns: DataTableColumn<Row>[]; footerRows?: ReactNode; footerWhenEmpty: true } {
  const isPhone = useErpPhoneLayout();
  if (isPhone) {
    return {
      columns: columns.map((column) => {
        const amount = amounts[column.id];
        if (!amount) return column;
        return { ...column, footer: <PhoneTotals {...{ amount, filtered, shownLabel, totalLabel }} /> };
      }),
      footerWhenEmpty: true,
    };
  }
  const line = (label: string, pick: (amount: ShownAndTotal) => ReactNode) =>
    columns.map((column, index) => (
      <TableCell key={column.id} className={amounts[column.id] ? "text-end font-mono" : undefined}>
        {index === 0 ? label : amounts[column.id] ? pick(amounts[column.id]) : null}
      </TableCell>
    ));
  return {
    columns,
    footerRows: (
      <>
        {filtered && (
          <TableRow className="text-muted-foreground" data-testid={shownTestId}>
            {line(shownLabel, (amount) => amount.shown)}
          </TableRow>
        )}
        <TableRow className="font-semibold">{line(totalLabel, (amount) => amount.total)}</TableRow>
      </>
    ),
    footerWhenEmpty: true,
  };
}

function PhoneTotals({
  amount,
  filtered,
  shownLabel,
  totalLabel,
}: {
  amount: ShownAndTotal;
  filtered: boolean;
  shownLabel: string;
  totalLabel: string;
}) {
  return (
    <>
      {filtered && (
        <span className="block font-normal text-muted-foreground">
          {shownLabel} <span className="font-mono">{amount.shown}</span>
        </span>
      )}
      <span className="block">
        {totalLabel} <span className="font-mono">{amount.total}</span>
      </span>
    </>
  );
}
