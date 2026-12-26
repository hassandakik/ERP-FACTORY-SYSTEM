import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import { Voucher } from "./types";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { EmptyState } from "@/components/ui/page-state";
import { DaybookTableState } from "@/components/daybook/DaybookFrame";
import type { DaybookTableProps } from "./daybookTableProps";
import { buildDaybookMobileItems } from "./daybookMobileItems";
import { buildDaybookDesktopRows } from "./daybookDesktopRows";
import { renderDaybookCondensedView } from "./DaybookCondensedView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

// The phone list is part of the page: the page is its only vertical scroller. An inner
// height-capped scroller nested in the scrolling page left two scrollbars, and on phones the
// inner one would not respond to swipes. The list also sits inside the rounded shell
// (`overflow: hidden`), so a negative margin would clip the cards' left and right edges.
const MOBILE_LIST_PROPS = {
  className: "sm:hidden",
  "data-history-scroll-region": "daybook-mobile",
} as const;

export function DaybookTable({
  displayedRows,
  visibleRows,
  offloadAlphabetical = false,
  viewMode,
  selectedRowId,
  setSelectedRowId,
  hiddenRowIds,
  setHiddenRowIds,
  showHidden,
  expandedVoucherId,
  setExpandedVoucherId,
  expandedCondensedGroups,
  setExpandedCondensedGroups,
  hideAmounts,
  accountNameCache,
  expandedLoading,
  expandedEntries,
  formatAmount,
  formatTransactionAmount,
  formatDisplayDate,
  formatDisplayTime,
  handleView,
  handleEdit,
  handleDelete,
  canEdit: canEditVoucher,
  canDelete: canDeleteVoucher,
  linkedVoucherIds,
  setDaybookRowLimit,
  DAYBOOK_PAGE_SIZE,
  navigate,
  isLoading = false,
  errorMessage = null,
  onRetry,
  columnHeaders = { date: null, type: null, description: null, amount: null },
}: DaybookTableProps) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const { allowed: changesAllowed } = useExistingRecordChangeAccess(); // View Only / Create Only
  const canEdit = (v: Voucher) => changesAllowed && canEditVoucher(v);
  const canDelete = () => changesAllowed && canDeleteVoucher();
  const daybookDesktopWindow = useBoundedTableRows({
    rowCount: displayedRows.length,
    rowHeight: 52,
    minimumRows: 120,
    overscan: 18,
    enabled: viewMode === "detailed" && expandedVoucherId === null,
  });
  const daybookMobileWindow = useBoundedTableRows({
    rowCount: displayedRows.length,
    rowHeight: 86,
    minimumRows: 80,
    overscan: 12,
    // Windowing needs the list to own its scroll; the phone list scrolls with the page and
    // renders at most one page (DAYBOOK_PAGE_SIZE) of rows, so it renders them all.
    enabled: false,
  });
  const desktopRows = displayedRows.slice(daybookDesktopWindow.startIndex, daybookDesktopWindow.endIndex);
  const mobileRows = displayedRows.slice(daybookMobileWindow.startIndex, daybookMobileWindow.endIndex);

  // Loading, failure and empty are three different situations. Rendering a bare
  // header for all three makes a failed request look like a day with no
  // transactions, so each one gets its own visible state.
  if (errorMessage || isLoading || visibleRows.length === 0) {
    return (
      <DaybookTableState
        isLoading={isLoading}
        errorMessage={errorMessage}
        onRetry={onRetry}
        isEmpty={visibleRows.length === 0}
      />
    );
  }
  if (viewMode === "condensed") {
    return renderDaybookCondensedView({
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
    });
  }
  const { tableRows } = buildDaybookDesktopRows({
    daybookDesktopWindow,
    hideAmounts,
    desktopRows,
    offloadAlphabetical,
    visibleRows,
    formatDisplayDate,
    formatAmount,
    selectedRowId,
    setSelectedRowId,
    navigate,
    hiddenRowIds,
    expandedVoucherId,
    showHidden,
    setExpandedVoucherId,
    formatDisplayTime,
    accountNameCache,
    handleView,
    handleEdit,
    canEdit,
    setHiddenRowIds,
    canDelete,
    linkedVoucherIds,
    handleDelete,
    expandedLoading,
    expandedEntries,
    formatTransactionAmount,
  });
  const { mobileItems } = buildDaybookMobileItems({
    daybookMobileWindow,
    mobileRows,
    offloadAlphabetical,
    visibleRows,
    formatDisplayDate,
    hideAmounts,
    formatAmount,
    navigate,
    hiddenRowIds,
    accountNameCache,
    showHidden,
    handleView,
    handleEdit,
    canEdit,
    canDelete,
    linkedVoucherIds,
    handleDelete,
  });

  const loadMoreButton = displayedRows.length < visibleRows.length && (
    <div className="flex justify-center pt-3 pb-1">
      <Button
        variant="outline"
        onClick={() => setDaybookRowLimit((prev) => prev + DAYBOOK_PAGE_SIZE)}
        data-testid="button-daybook-load-more"
      >
        {tNode("daybook.showMore", {
          min: Math.min(DAYBOOK_PAGE_SIZE, visibleRows.length - displayedRows.length),
          span: (
            <span className="ms-2 text-xs text-muted-foreground">
              {tNode("daybook.of", { count: displayedRows.length, count2: visibleRows.length })}
            </span>
          ),
        })}
      </Button>
    </div>
  );

  return (
    <>
      {/* ── Mobile card list (hidden on sm+) ── */}
      <div ref={daybookMobileWindow.scrollRef} {...MOBILE_LIST_PROPS}>
        {mobileItems.length === 0 ? <EmptyState title={t("daybook.noTransactionsFound")} /> : mobileItems}
        {loadMoreButton}
      </div>

      {/* ── Desktop table (hidden below sm) ── */}
      <div className="hidden sm:block">
        {/* prettier-ignore */}
        <ErpListTable pageKey="daybook-detailed" scrollLabel={t("daybook.detailedDaybook")} scrollRef={daybookDesktopWindow.scrollRef} wrapperClassName="max-h-(--workspace-table-max-height)">
          <DateTimeTableHeader columnHeaders={columnHeaders} hideAmounts={hideAmounts} />
          <TableBody className="text-foreground dark:[&_tr]:border-border/70 dark:[&_td]:border-border/70">
            {tableRows}
          </TableBody>
        </ErpListTable>
        {loadMoreButton}
      </div>
    </>
  );
}

function DateTimeTableHeader({
  columnHeaders,
  hideAmounts,
}: {
  columnHeaders: NonNullable<DaybookTableProps["columnHeaders"]>;
  hideAmounts: DaybookTableProps["hideAmounts"];
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <TableHeader className="sticky top-0 z-20 bg-muted [&_th]:bg-muted [&_th]:text-foreground/90">
      <TableRow>
        <TableHead className="sticky start-0 bg-muted z-10">
          <span className="flex items-center gap-1">{columnHeaders.date ?? t("daybook.dateTime")}</span>
        </TableHead>
        <TableHead>
          <span className="flex items-center gap-1">{columnHeaders.type ?? t("daybook.type")}</span>
        </TableHead>
        <TableHead>
          <span className="flex items-center gap-1">{columnHeaders.description ?? t("daybook.description")}</span>
        </TableHead>
        {!hideAmounts && (
          <TableHead className="text-end">
            <span className="flex items-center justify-end gap-1">{columnHeaders.amount ?? t("daybook.amount")}</span>
          </TableHead>
        )}
        <TableHead className="text-end">{t("daybook.actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
