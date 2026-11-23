// Extracted from ./daybookDesktopRows.tsx
import { parseISO } from "date-fns";
import { TableCell, TableRow } from "@/components/ui/table";
import { Voucher } from "./types";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import type { DaybookRow } from "@/pages/daybook/types";

export function buildDaybookDesktopRowsStep1(
  row: DaybookRow,
  offloadAlphabetical: {
    daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
    hideAmounts: DaybookTableProps["hideAmounts"];
    desktopRows: DaybookTableProps["displayedRows"];
    offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
    visibleRows: DaybookTableProps["visibleRows"];
    formatDisplayDate: DaybookTableProps["formatDisplayDate"];
    formatAmount: DaybookTableProps["formatAmount"];
    selectedRowId: DaybookTableProps["selectedRowId"];
    setSelectedRowId: DaybookTableProps["setSelectedRowId"];
    navigate: DaybookTableProps["navigate"];
    hiddenRowIds: DaybookTableProps["hiddenRowIds"];
    expandedVoucherId: DaybookTableProps["expandedVoucherId"];
    showHidden: DaybookTableProps["showHidden"];
    setExpandedVoucherId: DaybookTableProps["setExpandedVoucherId"];
    formatDisplayTime: DaybookTableProps["formatDisplayTime"];
    accountNameCache: DaybookTableProps["accountNameCache"];
    handleView: DaybookTableProps["handleView"];
    handleEdit: DaybookTableProps["handleEdit"];
    canEdit: (v: Voucher) => boolean;
    setHiddenRowIds: DaybookTableProps["setHiddenRowIds"];
    canDelete: () => boolean;
    linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
    handleDelete: DaybookTableProps["handleDelete"];
    expandedLoading: DaybookTableProps["expandedLoading"];
    expandedEntries: DaybookTableProps["expandedEntries"];
    formatTransactionAmount: DaybookTableProps["formatTransactionAmount"];
  }["offloadAlphabetical"],
  lastDate: string,
  visibleRows: {
    daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
    hideAmounts: DaybookTableProps["hideAmounts"];
    desktopRows: DaybookTableProps["displayedRows"];
    offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
    visibleRows: DaybookTableProps["visibleRows"];
    formatDisplayDate: DaybookTableProps["formatDisplayDate"];
    formatAmount: DaybookTableProps["formatAmount"];
    selectedRowId: DaybookTableProps["selectedRowId"];
    setSelectedRowId: DaybookTableProps["setSelectedRowId"];
    navigate: DaybookTableProps["navigate"];
    hiddenRowIds: DaybookTableProps["hiddenRowIds"];
    expandedVoucherId: DaybookTableProps["expandedVoucherId"];
    showHidden: DaybookTableProps["showHidden"];
    setExpandedVoucherId: DaybookTableProps["setExpandedVoucherId"];
    formatDisplayTime: DaybookTableProps["formatDisplayTime"];
    accountNameCache: DaybookTableProps["accountNameCache"];
    handleView: DaybookTableProps["handleView"];
    handleEdit: DaybookTableProps["handleEdit"];
    canEdit: (v: Voucher) => boolean;
    setHiddenRowIds: DaybookTableProps["setHiddenRowIds"];
    canDelete: () => boolean;
    linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
    handleDelete: DaybookTableProps["handleDelete"];
    expandedLoading: DaybookTableProps["expandedLoading"];
    expandedEntries: DaybookTableProps["expandedEntries"];
    formatTransactionAmount: DaybookTableProps["formatTransactionAmount"];
  }["visibleRows"],
  tableRows: React.JSX.Element[],
  hideAmounts: {
    daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
    hideAmounts: DaybookTableProps["hideAmounts"];
    desktopRows: DaybookTableProps["displayedRows"];
    offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
    visibleRows: DaybookTableProps["visibleRows"];
    formatDisplayDate: DaybookTableProps["formatDisplayDate"];
    formatAmount: DaybookTableProps["formatAmount"];
    selectedRowId: DaybookTableProps["selectedRowId"];
    setSelectedRowId: DaybookTableProps["setSelectedRowId"];
    navigate: DaybookTableProps["navigate"];
    hiddenRowIds: DaybookTableProps["hiddenRowIds"];
    expandedVoucherId: DaybookTableProps["expandedVoucherId"];
    showHidden: DaybookTableProps["showHidden"];
    setExpandedVoucherId: DaybookTableProps["setExpandedVoucherId"];
    formatDisplayTime: DaybookTableProps["formatDisplayTime"];
    accountNameCache: DaybookTableProps["accountNameCache"];
    handleView: DaybookTableProps["handleView"];
    handleEdit: DaybookTableProps["handleEdit"];
    canEdit: (v: Voucher) => boolean;
    setHiddenRowIds: DaybookTableProps["setHiddenRowIds"];
    canDelete: () => boolean;
    linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
    handleDelete: DaybookTableProps["handleDelete"];
    expandedLoading: DaybookTableProps["expandedLoading"];
    expandedEntries: DaybookTableProps["expandedEntries"];
    formatTransactionAmount: DaybookTableProps["formatTransactionAmount"];
  }["hideAmounts"],
  formatDisplayDate: {
    daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
    hideAmounts: DaybookTableProps["hideAmounts"];
    desktopRows: DaybookTableProps["displayedRows"];
    offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
    visibleRows: DaybookTableProps["visibleRows"];
    formatDisplayDate: DaybookTableProps["formatDisplayDate"];
    formatAmount: DaybookTableProps["formatAmount"];
    selectedRowId: DaybookTableProps["selectedRowId"];
    setSelectedRowId: DaybookTableProps["setSelectedRowId"];
    navigate: DaybookTableProps["navigate"];
    hiddenRowIds: DaybookTableProps["hiddenRowIds"];
    expandedVoucherId: DaybookTableProps["expandedVoucherId"];
    showHidden: DaybookTableProps["showHidden"];
    setExpandedVoucherId: DaybookTableProps["setExpandedVoucherId"];
    formatDisplayTime: DaybookTableProps["formatDisplayTime"];
    accountNameCache: DaybookTableProps["accountNameCache"];
    handleView: DaybookTableProps["handleView"];
    handleEdit: DaybookTableProps["handleEdit"];
    canEdit: (v: Voucher) => boolean;
    setHiddenRowIds: DaybookTableProps["setHiddenRowIds"];
    canDelete: () => boolean;
    linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
    handleDelete: DaybookTableProps["handleDelete"];
    expandedLoading: DaybookTableProps["expandedLoading"];
    expandedEntries: DaybookTableProps["expandedEntries"];
    formatTransactionAmount: DaybookTableProps["formatTransactionAmount"];
  }["formatDisplayDate"],
  formatAmount: {
    daybookDesktopWindow: ReturnType<typeof useBoundedTableRows>;
    hideAmounts: DaybookTableProps["hideAmounts"];
    desktopRows: DaybookTableProps["displayedRows"];
    offloadAlphabetical: Exclude<DaybookTableProps["offloadAlphabetical"], undefined>;
    visibleRows: DaybookTableProps["visibleRows"];
    formatDisplayDate: DaybookTableProps["formatDisplayDate"];
    formatAmount: DaybookTableProps["formatAmount"];
    selectedRowId: DaybookTableProps["selectedRowId"];
    setSelectedRowId: DaybookTableProps["setSelectedRowId"];
    navigate: DaybookTableProps["navigate"];
    hiddenRowIds: DaybookTableProps["hiddenRowIds"];
    expandedVoucherId: DaybookTableProps["expandedVoucherId"];
    showHidden: DaybookTableProps["showHidden"];
    setExpandedVoucherId: DaybookTableProps["setExpandedVoucherId"];
    formatDisplayTime: DaybookTableProps["formatDisplayTime"];
    accountNameCache: DaybookTableProps["accountNameCache"];
    handleView: DaybookTableProps["handleView"];
    handleEdit: DaybookTableProps["handleEdit"];
    canEdit: (v: Voucher) => boolean;
    setHiddenRowIds: DaybookTableProps["setHiddenRowIds"];
    canDelete: () => boolean;
    linkedVoucherIds: DaybookTableProps["linkedVoucherIds"];
    handleDelete: DaybookTableProps["handleDelete"];
    expandedLoading: DaybookTableProps["expandedLoading"];
    expandedEntries: DaybookTableProps["expandedEntries"];
    formatTransactionAmount: DaybookTableProps["formatTransactionAmount"];
  }["formatAmount"]
) {
  const rowDate = row._type === "voucher" ? row.data.voucherDate : row.data.offloadedAt.slice(0, 10);
  if (!offloadAlphabetical && rowDate !== lastDate) {
    const dayRows = visibleRows.filter((r) => {
      const d = r._type === "voucher" ? r.data.voucherDate : r.data.offloadedAt.slice(0, 10);
      return d === rowDate;
    });
    const dayTotal = dayRows.reduce((sum, r) => {
      const amt =
        r._type === "voucher"
          ? parseFloat(String(r.data.totalAmount || "0"))
          : parseFloat(String(r.data.itemsTotal || "0"));
      return sum + amt;
    }, 0);
    tableRows.push(
      <TableRow key={`date-sep-${rowDate}`} className="bg-muted/40 pointer-events-none select-none">
        <TableCell colSpan={hideAmounts ? 4 : 5} className="sticky left-0 bg-inherit z-10 py-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {formatDisplayDate(parseISO(rowDate))}
              <span className="ml-2 font-normal normal-case text-muted-foreground/70">
                ({dayRows.length} {dayRows.length === 1 ? "entry" : "entries"})
              </span>
            </span>
            {!hideAmounts && (
              <span className="text-xs font-mono font-medium text-muted-foreground">{formatAmount(dayTotal)}</span>
            )}
          </div>
        </TableCell>
      </TableRow>
    );
    lastDate = rowDate;
  }
  return { lastDate };
}
