// Extracted from ./daybookDesktopRows.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Voucher, ViewVoucherEntry } from "./types";
import type { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import type { DaybookTableProps } from "./daybookTableProps";
import { DaybookMessage } from "@/i18n/catalog/daybook";

/** Some view-entry payloads name the counterparty instead of filling accountName. */
type NamedViewVoucherEntry = ViewVoucherEntry & {
  supplierName?: React.ReactNode;
  employeeName?: React.ReactNode;
  assetName?: React.ReactNode;
};

export function appendDaybookExpandedEntries({
  isExpanded,
  tableRows,
  dvid,
  hideAmounts,
  expandedLoading,
  expandedEntries,
  formatTransactionAmount,
  formatAmount,
}: ExpandedEntryOptions) {
  if (isExpanded) {
    tableRows.push(
      <TableRow key={`${dvid}-expand`} className="bg-muted/25">
        <TableCell colSpan={hideAmounts ? 4 : 5} className="p-0">
          <div className="px-8 py-3 border-t border-dashed border-border/60 bg-muted/20">
            {expandedLoading ? (
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ) : expandedEntries.filter((e: ViewVoucherEntry) => !e.isStockItem && !e.stockItemId).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                <DaybookMessage k="daybook.noLedgerEntriesFound" />
              </p>
            ) : (
              <div className="space-y-0.5">
                {expandedEntries
                  .filter((e: ViewVoucherEntry) => !e.isStockItem && !e.stockItemId)
                  .map((e: NamedViewVoucherEntry, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-sm py-0.5">
                      <span className="text-foreground/85 truncate max-w-xs">
                        {e.accountName || e.supplierName || e.employeeName || e.assetName || "—"}
                        {e.narration && (
                          <span className="ms-2 text-xs italic text-muted-foreground">{e.narration}</span>
                        )}
                      </span>
                      <div className="flex items-center gap-4 shrink-0 ms-4">
                        {parseFloat(e.debitAmount || "0") > 0 && !hideAmounts && (
                          <EntryDebitAmount
                            formatTransactionAmount={formatTransactionAmount}
                            e={e}
                            formatAmount={formatAmount}
                          />
                        )}
                        {parseFloat(e.creditAmount || "0") > 0 && !hideAmounts && (
                          <span className="font-mono text-xs font-medium text-destructive-soft-foreground">
                            <DaybookMessage
                              k="daybook.cr"
                              params={{
                                value:
                                  formatTransactionAmount && e.transactionCurrency
                                    ? formatTransactionAmount(
                                        e.transactionCreditAmount || e.creditAmount,
                                        e.transactionCurrency
                                      )
                                    : formatAmount(parseFloat(e.creditAmount)),
                              }}
                            />
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </TableCell>
      </TableRow>
    );
  }
}

type ExpandedEntryOptions = {
  isExpanded: boolean;
  tableRows: React.JSX.Element[];
  dvid: string;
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
  }["hideAmounts"];
  expandedLoading: {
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
  }["expandedLoading"];
  expandedEntries: {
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
  }["expandedEntries"];
  formatTransactionAmount: {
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
  }["formatTransactionAmount"];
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
  }["formatAmount"];
};

function EntryDebitAmount({
  formatTransactionAmount,
  e,
  formatAmount,
}: {
  formatTransactionAmount: ((amt: number | string | null | undefined, currency: string) => string) | undefined;
  e: NamedViewVoucherEntry;
  formatAmount: (amt: number | string | null | undefined) => string;
}) {
  return (
    <span className="font-mono text-xs font-medium text-success-soft-foreground">
      <DaybookMessage
        k="daybook.dr"
        params={{
          value:
            formatTransactionAmount && e.transactionCurrency
              ? formatTransactionAmount(e.transactionDebitAmount || e.debitAmount, e.transactionCurrency)
              : formatAmount(parseFloat(e.debitAmount)),
        }}
      />
    </span>
  );
}
