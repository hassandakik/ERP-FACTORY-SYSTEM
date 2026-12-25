// Extracted from ./daybookDesktopRows.tsx
import { Package, Eye, ExternalLink } from "lucide-react";
import { parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Voucher } from "./types";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import type { OffloadListItem } from "@/pages/daybook/types";
import { daybookText, DaybookMessage } from "@/i18n/catalog/daybook";

export function appendDaybookOffloadRow(
  row: { _type: "offload"; data: OffloadListItem },
  tableRows: React.JSX.Element[],
  selectedRowId: {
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
  }["selectedRowId"],
  setSelectedRowId: {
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
  }["setSelectedRowId"],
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
  }["formatAmount"],
  navigate: {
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
  }["navigate"]
) {
  const o = row.data;
  const rid = `offload-${o.id}`;
  tableRows.push(
    <TableRow
      key={rid}
      data-row-id={rid}
      data-testid={`row-offload-${o.id}`}
      className={cn(
        "group cursor-pointer",
        o.suspended && "opacity-60",
        selectedRowId === rid ? "bg-accent/30" : "hover:bg-muted/40"
      )}
      onClick={() => setSelectedRowId(rid)}
    >
      <TableCell className="font-medium sticky start-0 bg-inherit z-10">
        {formatDisplayDate(parseISO(o.offloadedAt.slice(0, 10)))}
      </TableCell>
      {renderTableCell(o)}
      <TableCell className="max-w-md truncate">
        {o.containerNumber}
        {o.locationName ? ` — ${o.locationName}` : ""}
      </TableCell>
      {!hideAmounts && (
        <TableCell className="text-end font-mono font-medium">{formatAmount(Number(o.itemsTotal))}</TableCell>
      )}
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-1 opacity-70 hover:opacity-100 group-hover:opacity-100 focus-within:opacity-100 touch:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-150">
          <Button
            aria-label={daybookText("daybook.view")}
            variant="ghost"
            size="icon"
            onClick={() => navigate(`/offloads/${o.id}`)}
            data-testid={`button-view-offload-${o.id}`}
          >
            <Eye className="w-4 h-4" />
          </Button>
          <Button
            aria-label={daybookText("daybook.open")}
            variant="ghost"
            size="icon"
            onClick={() => navigate(`/containers/${o.containerId}`)}
            data-testid={`button-goto-container-${o.id}`}
          >
            <ExternalLink className="w-4 h-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function renderTableCell(o: OffloadListItem) {
  return (
    <TableCell>
      <Badge className="bg-warning-soft text-warning-soft-foreground border-warning-soft-border">
        <Package className="w-3 h-3 me-1" />
        <DaybookMessage k="daybook.offload" />
      </Badge>
      {o.suspended && (
        <Badge variant="outline" data-testid={`badge-offload-suspended-${o.id}`} className="text-xs ms-1">
          <DaybookMessage k="daybook.suspended" />
        </Badge>
      )}
    </TableCell>
  );
}
