// Extracted from ./DaybookTable.tsx: the condensed (grouped by date and voucher type) Daybook view.
import { ErpListTable } from "@/erp-core";
import { TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CondensedDateRows, groupCondensedRows, type CondensedRowContext } from "./DaybookCondensedRows";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import { DaybookMessage, daybookText } from "@/i18n/catalog/daybook";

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
    // prettier-ignore
    <ErpListTable pageKey="daybook-condensed" scrollLabel={daybookText("daybook.condensedDaybook")} scrollRef={daybookDesktopWindow.scrollRef} wrapperClassName="max-h-(--workspace-table-max-height)">
        <TableHeader className="sticky top-0 z-20 bg-muted [&_th]:bg-muted [&_th]:text-foreground/90">
          <TableRow>
            <TableHead className="sticky start-0 bg-muted z-10 ps-4">
              <span className="flex items-center gap-1">{offloadAlphabetical ? <DaybookMessage k="daybook.offloadedContainers" /> : null} {columnHeaders.date ?? <DaybookMessage k="daybook.date" />} / {columnHeaders.type ?? <DaybookMessage k="daybook.type" />}</span>
            </TableHead>
            <TableHead className="text-end"><DaybookMessage k="daybook.count" /></TableHead>
            {!hideAmounts && <TableHead className="text-end"><span className="flex items-center justify-end gap-1">{columnHeaders.amount ?? <DaybookMessage k="daybook.total" />}</span></TableHead>}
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
