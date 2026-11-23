// Extracted from ./daybookDesktopRows.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import { Voucher } from "./types";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import type { buildDaybookDesktopRowsStep4 } from "./buildDaybookDesktopRowsStep4";

export function buildDaybookDesktopRowsStep5(
  { tableRows }: Pick<ReturnType<typeof buildDaybookDesktopRowsStep4>, "tableRows">,
  daybookDesktopWindow: {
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
  }["daybookDesktopWindow"],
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
  }["hideAmounts"]
) {
  if (daybookDesktopWindow.bottomSpacerHeight > 0) {
    tableRows.push(
      <TableRow key="daybook-virtual-spacer-bottom" aria-hidden="true" data-testid="daybook-virtual-spacer-bottom">
        <TableCell
          colSpan={hideAmounts ? 4 : 5}
          className="p-0 border-0"
          style={{ height: daybookDesktopWindow.bottomSpacerHeight }}
        />
      </TableRow>
    );
  }

  return { tableRows };
}
