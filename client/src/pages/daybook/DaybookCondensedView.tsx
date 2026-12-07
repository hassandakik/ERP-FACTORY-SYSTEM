// Extracted from ./DaybookTable.tsx: the condensed (grouped by date and voucher type) Daybook view.
import { ErpListTable } from "@/erp-core";
import { TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CondensedDateRows, groupCondensedRows, type CondensedRowContext } from "./DaybookCondensedRows";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";

export function renderDaybookCondensedView({
  visibleRows,
  offloadAlphabetical,
  setExpandedCondensedGroups,
  daybookDesktopWindow,
  hideAmounts,
  expandedCondensedGroups,
  formatDisplayDate,
  formatAmount,
  navigate,
  accountNameCache,
  handleView,
  columnHeaders,
}: {
  visibleRows: DaybookTableProps["visibleRows"];
  offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
  setExpandedCondensedGroups: DaybookTableProps["setExpandedCondensedGroups"];
  daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
  hideAmounts: DaybookTableProps["hideAmounts"];
  expandedCondensedGroups: DaybookTableProps["expandedCondensedGroups"];
  formatDisplayDate: DaybookTableProps["formatDisplayDate"];
  formatAmount: DaybookTableProps["formatAmount"];
  navigate: DaybookTableProps["navigate"];
  accountNameCache: DaybookTableProps["accountNameCache"];
  handleView: DaybookTableProps["handleView"];
  columnHeaders: NonNullable<DaybookTableProps["columnHeaders"]>;
}) {
  const { dateOrder, dateGroups } = groupCondensedRows(visibleRows, offloadAlphabetical);

  const toggle = (key: string) =>
    setExpandedCondensedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const ctx: CondensedRowContext = {
    offloadAlphabetical,
    hideAmounts,
    expandedCondensedGroups,
    formatDisplayDate,
    formatAmount,
    navigate,
    accountNameCache,
    handleView,
    toggle,
  };

  return (
    // build/vitePaginationPlugin.ts matches this opening tag on one line.
    // prettier-ignore
    <ErpListTable pageKey="daybook-condensed" scrollLabel="Condensed daybook" scrollRef={daybookDesktopWindow.scrollRef} wrapperClassName="max-h-[calc(100dvh-220px)]">
        <TableHeader className="sticky top-0 z-20 bg-muted [&_th]:bg-muted [&_th]:text-foreground/90">
          <TableRow>
            <TableHead className="sticky left-0 bg-muted z-10 pl-4">
              <span className="flex items-center gap-1">{offloadAlphabetical ? "Offloaded containers" : null} {columnHeaders.date ?? "Date"} / {columnHeaders.type ?? "Type"}</span>
            </TableHead>
            <TableHead className="text-right">Count</TableHead>
            {!hideAmounts && <TableHead className="text-right"><span className="flex items-center justify-end gap-1">{columnHeaders.amount ?? "Total"}</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody className="text-foreground dark:[&_tr]:border-border/70 dark:[&_td]:border-border/70">
          {dateOrder.map((date) => (
            <CondensedDateRows key={`date-${date}`} date={date} dg={dateGroups[date]} ctx={ctx} />
          ))}
        </TableBody>
      </ErpListTable>
  );
}
